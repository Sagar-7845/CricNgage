// Keeps one room in step with the server: makes or joins the server room, opens and settles the
// questions (the phone that made the server room does this), sends your calls and reads the
// leaderboard. No React, and the server client is passed in, so it can be tested.
import { MILESTONE_SECONDS, createMilestoneState, decide, stepMilestones } from '../match/milestones.js';
import { WINDOW_SECONDS, createCallState, probabilities, stepCalls } from '../match/overCall.js';
import { windowKind } from '../match/phases.js';
import { answerFor, milestoneQuestions, milestoneRef, nextOverQuestions, nextOverRef } from './serverCalls.js';

const GRACE_SECONDS = 5; // so a call locked at zero still arrives in time
const RETRY_MS = 1500;

export function createRoomSync({ api, code, me, matchId, feed, publishRoom, onChange, onNotice, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let state = { roomId: null, host: false, windows: [], board: null };
  let processed = null; // how many events have been looked at for new questions
  let toOpen = []; // questions the server has not confirmed yet
  let working = false;

  const set = (patch) => {
    state = { ...state, ...patch };
    onChange?.(state);
  };

  /** Join the room the Firebase side names; if there is none yet, the Firebase host makes one. */
  async function connect({ serverRoom, isHost }) {
    if (state.roomId && (!serverRoom || serverRoom === state.roomId)) return;
    if (serverRoom) {
      const room = await api.request('POST', `/rooms/${serverRoom}/join`, { body: { player_ref: me } });
      set({ roomId: room.id, host: room.role === 'host' });
    } else if (isHost) {
      const room = await api.request('POST', '/rooms', { body: { name: code, match_id: matchId, player_ref: me } });
      set({ roomId: room.id, host: true });
      await publishRoom(room.id);
    }
  }

  /** The host role can be handed to us, so read it from the leaderboard each round. */
  async function followRole(board) {
    const userId = (await api.session?.())?.userId;
    const row = board.find((r) => r.user_id === userId);
    if (!row) return;
    const host = row.role === 'host';
    if (host === state.host) return;
    processed = null; // a new host starts from the ball on screen, never the backlog
    toOpen = [];
    set({ host });
  }

  /** Before leaving: give the host role to the first of `playerRefs` who is on the server.
   *  Returns true if someone took it. A closed tab never gets this far. */
  async function handOver(playerRefs) {
    if (!state.host || !state.roomId) return false;
    const onServer = new Set((state.board ?? []).map((r) => r.player_ref));
    for (const playerRef of playerRefs) {
      if (!onServer.has(playerRef)) continue;
      try {
        await api.request('POST', `/rooms/${state.roomId}/host`, { body: { player_ref: playerRef } });
        set({ host: false });
        return true;
      } catch {
        return false; // unreachable, or we are no longer the host: leaving goes ahead anyway
      }
    }
    return false;
  }

  /** Which questions have just become due? The same engines the screens use decide it. */
  function collect(events) {
    if (processed === null || events.length < processed) processed = events.length; // never the backlog
    if (events.length === processed) return;
    const emitted = feed.emittedAt?.(events.length);
    const openedAt = emitted == null ? now() : emitted - (feed.serverNow() - now());
    const fresh = now() - openedAt < (WINDOW_SECONDS - 2) * 1000;
    const shared = { events, now: openedAt, maxOvers: feed.info.overs, blocked: false, fresh };
    const next = stepCalls({ ...createCallState(), processed }, { ...shared, probs: (ctx) => probabilities(feed.overOutcomes, ctx), opensBefore: (n) => windowKind(n) === 'over' }).window;
    const milestone = feed.milestoneData
      ? stepMilestones({ ...createMilestoneState(), processed }, { ...shared, data: feed.milestoneData, opensBefore: (n) => windowKind(n) === 'milestone' }).window
      : null;
    processed = events.length;
    if (next) toOpen.push(...nextOverQuestions(next).map((q) => ({ ...q, until: openedAt + WINDOW_SECONDS * 1000 })));
    if (milestone) toOpen.push(...milestoneQuestions(milestone).map((q) => ({ ...q, until: openedAt + MILESTONE_SECONDS * 1000 })));
  }

  async function openDue() {
    const waiting = [];
    for (const { until, ...question } of toOpen) {
      const seconds = Math.ceil((until - now()) / 1000);
      if (seconds <= 0) continue; // too late to be fair
      try {
        await api.request('POST', `/rooms/${state.roomId}/windows`, { body: { ...question, lock_seconds: seconds + GRACE_SECONDS } });
      } catch (e) {
        if (e.status === 0 || (e.status >= 502 && e.status <= 504)) waiting.push({ ...question, until });
        else throw e;
      }
    }
    toOpen = waiting;
  }

  /** Settle every question the match has now answered. */
  async function settleDue(events, windows) {
    for (const w of windows) {
      if (w.status === 'settled' || !w.ref) continue;
      const answer = answerFor(w.ref, events, decide, feed.milestoneData);
      if (answer === null) continue;
      if (!w.locked) await api.request('POST', `/windows/${w.id}/close`);
      await api.request('POST', `/windows/${w.id}/settle`, { body: { correct_choice: answer } });
    }
  }

  /** One round. Safe to call often: rounds never overlap, and every step can be repeated. */
  async function tick({ events, serverRoom, isHost }) {
    // note new questions first, so a slow request cannot make us miss one
    if (state.host) collect(events);
    if (working) return;
    working = true;
    try {
      await connect({ serverRoom, isHost });
      if (!state.roomId) return;
      if (state.host) {
        if (processed === null) processed = events.length;
        await openDue();
      }
      const windows = await api.request('GET', `/rooms/${state.roomId}/windows`);
      if (state.host) await settleDue(events, windows);
      const board = await api.request('GET', `/rooms/${state.roomId}/leaderboard`);
      set({ windows, board });
      await followRole(board);
    } catch (e) {
      if (e.status === 403) set({ roomId: null, host: false }); // a new login: join again
      if (e.status === 0 || (e.status >= 502 && e.status <= 504)) onNotice?.('The call server is waking up or cannot be reached. Trying again.');
    } finally {
      working = false;
    }
  }

  /** Send one answer, retrying while there is still time. */
  async function sendOne(ref, choice, deadline) {
    for (;;) {
      try {
        const found = state.windows.find((w) => w.ref === ref)
          ?? (state.roomId ? (await api.request('GET', `/rooms/${state.roomId}/windows`)).find((w) => w.ref === ref) : null);
        if (found) {
          await api.request('POST', `/windows/${found.id}/calls`, { body: { choice }, key: ref });
          return 'sent';
        }
      } catch (e) {
        if (e.status === 409) return 'sent'; // this player already called it
        if (e.status === 423) return 'late';
        if (e.status !== 0 && !(e.status >= 502 && e.status <= 504)) return 'failed';
      }
      if (now() >= deadline) return 'late';
      await wait(RETRY_MS);
    }
  }

  async function send(entries, lockAt) {
    const deadline = lockAt ?? now() + WINDOW_SECONDS * 1000;
    const results = await Promise.all(entries.map(([ref, choice]) => sendOne(ref, choice, deadline)));
    if (results.includes('late')) onNotice?.('A call was too late and was not counted.');
    else if (results.includes('failed')) onNotice?.('The call server did not accept a call.');
    return results;
  }

  return {
    getState: () => state,
    tick,
    handOver,
    /** A locked Next Over Call: `calls` is { runs?, wicket?, boundary? }. */
    sendNextOver: (windowId, calls, lockAt) => send(Object.entries(calls).map(([c, v]) => [nextOverRef(windowId, c), v]), lockAt),
    /** Locked Milestone calls: [{ windowId, id, choice }]. */
    sendMilestones: (calls) => send(calls.map((c) => [milestoneRef(c.windowId, c.id), c.choice])),
  };
}
