// What a room sends to the server, and how the server's answers come back. Pure: no React, no
// network. Used only when VITE_API_URL is set.
//
// Each question of a call window is one server window, named by a `ref` that every phone can
// work out for itself:  next:{innings-over}:{runs|wicket|boundary}   ms:{window id}:{call id}
import { answers, bandKind, callPoints, categoriesFor, overOutcome } from '../match/overCall.js';
import { generateCalls, optionsFor } from '../match/milestones.js';

/** The ledger features the server is in charge of. The others stay on Firebase. */
export const SERVER_FEATURES = ['call', 'milestone'];
const featureOfType = (type) => (type.startsWith('milestone') ? 'milestone' : 'call');

export const nextOverRef = (windowId, category) => `next:${windowId}:${category}`;
export const milestoneRef = (windowId, callId) => `ms:${windowId}:${callId}`;

const clampPoints = (p) => Math.min(1000, Math.max(1, Math.round(Number.isFinite(p) ? p : 1000)));

/** Who could take over as server host when `me` leaves: the other members who are online,
 *  earliest joined first (the order the room hands over its replay controls). */
export const nextHostRefs = (members, me) => members.filter((m) => m.online && m.id !== me).map((m) => m.id);

/** The three questions of a Next Over Call window, with what each answer pays. */
export function nextOverQuestions(window) {
  return categoriesFor(window.kind).map((c) => ({
    ref: nextOverRef(window.id, c.id),
    type: `call_${c.id}`,
    choice_points: Object.fromEntries(c.options.map((o) => [o.id, clampPoints(callPoints(window.probs[c.id][o.id]))])),
  }));
}

export function milestoneQuestions(window) {
  return window.calls.map((call) => ({
    ref: milestoneRef(window.id, call.id),
    type: `milestone_${call.kind}`,
    choice_points: Object.fromEntries(optionsFor(call).map((o) => [o.id, clampPoints(o.points)])),
  }));
}

/** The calls of the Milestone window after `completed` overs, worked out again from the log. */
export function milestoneCallsAt(events, innings, completed, data) {
  let legal = 0;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.type !== 'ball' || !e.legal || e.innings !== innings || e.over !== completed - 1) continue;
    legal += 1;
    if (legal === 6) return generateCalls(events.slice(0, i + 1), innings, completed, data);
  }
  return [];
}

/** The right answer to a question, or null if the match has not decided it yet. */
export function answerFor(ref, events, decide, milestoneData) {
  const [kind, windowId, ...rest] = ref.split(':');
  const part = rest.join(':');
  if (kind === 'next') {
    const [innings, over] = windowId.split('-').map(Number);
    const outcome = overOutcome(events, innings, over);
    return outcome.finished ? answers(outcome, bandKind(over))[part] ?? null : null;
  }
  const [, innings, completed] = windowId.split('-').map(Number);
  const call = milestoneCallsAt(events, innings, completed, milestoneData).find((c) => c.id === part);
  return call ? decide(call.settle, events, innings) : null;
}

/**
 * The room's scores with the server's totals in place of Firebase's for the server's features,
 * in the shape the room stores scores, so the ledger and leaderboard work unchanged.
 * `board`: the server's leaderboard rows ({ player_ref, by_type }).
 */
export function mergeScores(roomScores = {}, board = []) {
  const merged = {};
  for (const [playerId, mine] of Object.entries(roomScores ?? {})) {
    merged[playerId] = Object.fromEntries(Object.entries(mine ?? {}).filter(([, e]) => !SERVER_FEATURES.includes(e?.source)));
  }
  for (const row of board) {
    if (!row.player_ref) continue;
    const mine = (merged[row.player_ref] ??= {});
    for (const [type, points] of Object.entries(row.by_type ?? {})) {
      const feature = featureOfType(type);
      const key = `server-${feature}`;
      // added up, because one player can have several server rows (a new login after a long break)
      mine[key] = { points: (mine[key]?.points ?? 0) + points, source: feature, label: 'Server', ball: '', at: 0 };
    }
  }
  return merged;
}

/** How many in the room got each question of a finished over right: { runs: { right, total } }. */
export function tallyFromServer(windows, entry, events) {
  const tally = {};
  for (const category of categoriesFor(entry.kind)) {
    const ref = nextOverRef(entry.id, category.id);
    const counts = windows.find((w) => w.ref === ref)?.choice_counts;
    if (!counts) continue;
    const right = answerFor(ref, events);
    tally[category.id] = { right: counts[right] ?? 0, total: Object.values(counts).reduce((a, n) => a + n, 0) };
  }
  return tally;
}
