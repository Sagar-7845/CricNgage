// Match feeds. The UI depends only on the MatchFeed interface, so a real live data source
// can replace the replay later without touching the screens.
//
// MatchFeed
//   info                      static match info (teams, event, venue, date, ...)
//   kind                      'replay' | 'live'
//   getSnapshot()             { events, status } (the same object until something changes)
//                               events: append-only array of frozen events, oldest first
//                               status: { playing, speed, position, total, finished }
//   subscribe(listener)       call listener() after every change; returns unsubscribe()
//   history                   optional head-to-head data for the trigger engine
//   overHistogram             optional data/ipl-overs.json shape, used to price Challenge claims
//   overOutcomes              optional data/ipl-next-over.json shape, used to price Next Over Call
//   milestoneData / tossData  optional data/ipl-milestones.json and data/ipl-toss.json, used to price Milestone Call and Toss Call
//
// Replay feeds also have play(), pause(), setSpeed(speed) and dispose().
// A live feed would append events as they arrive and leave those controls out.

/** Seconds between balls at 1x: roughly the real pace of a T20 innings. */
export const BALL_SECONDS_AT_1X = 40;
export const REPLAY_SPEEDS = [1, 10, 30];

/**
 * Replay a parsed match (from parseCricsheet) as if it were live. Each ball takes
 * BALL_SECONDS_AT_1X / speed seconds; innings and match markers arrive straight after the
 * ball before them. `timers` is injectable for tests.
 */
export function createReplayFeed(parsed, { history = null, overHistogram = null, overOutcomes = null, milestoneData = null, tossData = null, seekable = false, speeds = REPLAY_SPEEDS, timers = globalThis } = {}) {
  const source = parsed.events;
  let log = [];
  let playing = false;
  let speed = 1;
  let timer = null;
  let snapshot = makeSnapshot();
  const listeners = new Set();

  function makeSnapshot() {
    return {
      events: log,
      status: { playing, speed, position: log.length, total: source.length, finished: log.length === source.length },
    };
  }

  function changed() {
    snapshot = makeSnapshot();
    for (const l of [...listeners]) l();
  }

  function delayFor(event) {
    return event.type === 'ball' ? (BALL_SECONDS_AT_1X * 1000) / speed : 0;
  }

  function schedule() {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
    if (!playing || log.length >= source.length) return;
    timer = timers.setTimeout(tick, delayFor(source[log.length]));
  }

  function tick() {
    timer = null;
    // Emit the next event, plus any non-ball markers that follow it straight away.
    do {
      log = [...log, source[log.length]];
    } while (log.length < source.length && source[log.length].type !== 'ball');
    if (log.length >= source.length) playing = false;
    changed();
    schedule();
  }

  return {
    kind: 'replay',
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
    play() {
      if (playing || log.length >= source.length) return;
      playing = true;
      // The first press shows the innings opening at once rather than waiting a ball.
      if (log.length === 0) {
        while (log.length < source.length && source[log.length].type !== 'ball') log = [...log, source[log.length]];
      }
      changed();
      schedule();
    },
    pause() {
      if (!playing) return;
      playing = false;
      schedule();
      changed();
    },
    setSpeed(next) {
      if (!speeds.includes(next) || next === speed) return;
      speed = next;
      changed();
      schedule(); // the next ball arrives at the new pace
    },
    speeds,
    /**
     * Demo Tour only: jump to a position (a count of events), pausing there. Returns the position
     * it landed on: the next boundary where a ball is due (so a ball never shows half-way).
     * Everything that follows the feed must rebuild itself from the log afterwards.
     */
    ...(seekable
      ? {
          source,
          seek(position) {
            let p = Math.max(0, Math.min(source.length, Math.round(position)));
            if (p > 0) while (p < source.length && source[p].type !== 'ball') p += 1;
            log = source.slice(0, p);
            playing = false;
            schedule();
            changed();
            return p;
          },
        }
      : {}),
    dispose() {
      playing = false;
      schedule();
      listeners.clear();
    },
  };
}
