// A MatchFeed that follows the room's shared replay clock (see rooms/syncReplay.js): everyone in
// a room sees the same ball at the same moment. Only the host's controls write to the room.
import { controlReplay, initialReplay, nextStepAt, positionAt, reachedAt } from '../rooms/syncReplay.js';

/**
 * @param parsed from parseCricsheet
 * @param {{ serverNow: () => number, write: (state) => void, history?, overHistogram?, overOutcomes?, timers? }} options
 *   serverNow: the room's server clock (device time plus the server offset)
 *   write: publish a new replay state (the host's controls call it)
 */
export function createSyncedFeed(parsed, { serverNow, write, history = null, overHistogram = null, overOutcomes = null, milestoneData = null, tossData = null, timers = globalThis }) {
  const source = parsed.events;
  let replay = initialReplay();
  let canControl = false;
  let position = 0;
  let events = [];
  let timer = null;
  let snapshot = makeSnapshot();
  const listeners = new Set();

  function makeSnapshot() {
    return {
      events,
      status: { playing: replay.playing && position < source.length, speed: replay.speed, position, total: source.length, finished: position >= source.length, canControl },
    };
  }

  function emit() {
    snapshot = makeSnapshot();
    for (const l of [...listeners]) l();
  }

  /** Work out where the room is now; publish only if something visible changed. */
  function refresh(force = false) {
    // Never step back: a ball already shown stays shown. The server's time for a write can turn out
    // a little later than this phone estimated, and the call engines rely on the list only growing.
    // (A room has no rewind control.)
    const next = Math.max(position, positionAt(source, replay, serverNow()));
    if (next !== position || force) {
      if (next !== position) events = source.slice(0, next);
      position = next;
      emit();
    }
    schedule();
  }

  function schedule() {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
    const now = serverNow();
    const due = nextStepAt(source, replay, now);
    if (due !== null) timer = timers.setTimeout(() => refresh(), Math.max(0, due - now) + 5);
  }

  /**
   * The host's controls. Nothing is written when nothing changes: writing restamps the time while
   * keeping the old saved position, which would rewind the whole room to that ball.
   */
  function control(action) {
    if (!canControl) return;
    const next = controlReplay(source, replay, action, serverNow());
    if (next !== replay) write(next);
  }

  return {
    kind: 'room',
    info: parsed.info,
    history,
    overHistogram,
    overOutcomes,
    milestoneData,
    tossData,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** The room's replay state changed (from the database). */
    setReplay(next) {
      replay = next ?? initialReplay();
      refresh(true);
    },
    setCanControl(value) {
      if (value === canControl) return;
      canControl = value;
      emit();
    },
    play: () => control({ type: 'play' }),
    pause: () => control({ type: 'pause' }),
    setSpeed: (speed) => control({ type: 'speed', speed }),
    /** Server time at which the log reached `count` events (when that event was shown), or null. */
    emittedAt: (count) => reachedAt(source, replay, count),
    serverNow,
    /** Stop the timer. Listeners stay, so the feed survives a React effect re-run. */
    dispose() {
      if (timer !== null) timers.clearTimeout(timer);
      timer = null;
    },
  };
}
