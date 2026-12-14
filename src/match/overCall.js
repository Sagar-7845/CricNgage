// Next Over Call: before each over, call its runs band, whether a wicket falls and whether there
// is a boundary. Pure functions and a reducer over the event log; no timers, no DOM.
//
// Flow: the 6th legal ball of an over opens a window for the next over (unless the innings is
// ending or a Play the over duel is in progress). Choices can change until the window locks:
// when the next over's first ball arrives, or when the countdown ends. Locked calls settle
// from the feed once that over is finished. Points only; nothing here is money or a prize.
import { isWicketKind } from './cricsheet.js';

export const WINDOW_SECONDS = 30;
export const POINTS_BASE = 10;
export const RECENT_LIMIT = 8;

/**
 * The run bands. Overs 1 to 15 use three bands; the death overs (16 to 20), where scores run
 * higher, use four, shown as a 2 by 2 grid. `id` is what a call stores.
 */
export const RUN_BANDS = {
  early: [
    { id: 'low', label: '0 to 5', min: 0, max: 5 },
    { id: 'mid', label: '6 to 9', min: 6, max: 9 },
    { id: 'high', label: '10 or more', min: 10, max: Infinity },
  ],
  death: [
    { id: 'u10', label: 'Under 10', min: 0, max: 9 },
    { id: 'b10', label: '10 to 14', min: 10, max: 14 },
    { id: 'b15', label: '15 to 19', min: 15, max: 19 },
    { id: 'b20', label: '20 or more', min: 20, max: Infinity },
  ],
};
export const DEATH_FROM_OVER = 16; // over numbers from 1

/** Which bands apply to the over about to be bowled (`over0` counts from 0, so over 16 is 15). */
export const bandKind = (over0) => (over0 >= DEATH_FROM_OVER - 1 ? 'death' : 'early');

/** The three questions and their options for a band kind. */
export const categoriesFor = (kind = 'early') => [
  {
    id: 'runs',
    title: 'Runs in the over',
    options: RUN_BANDS[kind],
  },
  {
    id: 'wicket',
    title: 'A wicket falls',
    options: [
      { id: 'yes', label: 'Wicket' },
      { id: 'no', label: 'No wicket' },
    ],
  },
  {
    id: 'boundary',
    title: 'A boundary',
    options: [
      { id: 'yes', label: 'Boundary' },
      { id: 'no', label: 'No boundary' },
    ],
  },
];

/** The early-over questions (kept for callers that do not care about the phase). */
export const CATEGORIES = categoriesFor('early');

const category = (id, kind = 'early') => categoriesFor(kind).find((c) => c.id === id);
export const optionLabel = (cat, choice, kind = 'early') => category(cat, kind).options.find((o) => o.id === choice).label;

// ----- context: phase, wickets fallen and innings -----

const phaseIdx = (over0) => (over0 < 6 ? 0 : over0 < 15 ? 1 : 2);
const wicketIdx = (w) => (w <= 2 ? 0 : w <= 5 ? 1 : 2);

/** The bucket key in data/ipl-context-odds.json for an over about to be bowled. */
export const contextKey = ({ over = 0, wickets = 0, innings = 1 } = {}) => `${phaseIdx(over)}-${wicketIdx(wickets)}-${innings === 2 ? 1 : 0}`;

/** Wickets that have fallen in an innings so far: the context for the next over's odds. */
export function overContext(events, innings, nextOver0) {
  let wickets = 0;
  for (const e of events) if (e.type === 'ball' && e.innings === innings) wickets += e.wickets.filter((w) => isWicketKind(w.kind)).length;
  return { over: nextOver0, wickets, innings };
}

/**
 * Probability of every option. With the context-aware data (data/ipl-context-odds.json) the
 * counts come from the bucket for the over's phase, wickets fallen and innings (`ctx`); the
 * older single table (data/ipl-next-over.json) still works and ignores `ctx`.
 * @returns {{ runs: Record<string, number>, wicket: Record<string, number>, boundary: Record<string, number> }}
 */
export function probabilities(data, ctx = {}) {
  const kind = bandKind(ctx.over ?? 0);
  const bucket = data.buckets ? data.buckets[contextKey(ctx)] : data;
  const total = bucket.overs;
  const runs = {};
  for (const o of RUN_BANDS[kind]) {
    let n = 0;
    bucket.runs.forEach((count, r) => {
      if (r >= o.min && r <= o.max) n += count;
    });
    runs[o.id] = n / total;
  }
  return {
    runs,
    wicket: { yes: bucket.wicket / total, no: 1 - bucket.wicket / total },
    boundary: { yes: bucket.boundary / total, no: 1 - bucket.boundary / total },
  };
}

/** Points for one correct call: 10 divided by its probability, rounded. */
export function callPoints(p) {
  return Math.round(POINTS_BASE / p);
}

/** What one over produced, from the log. `finished` once six legal balls are in or its innings ended. */
export function overOutcome(events, innings, over) {
  let runs = 0;
  let legal = 0;
  let wicket = false;
  let boundary = false;
  let started = false;
  let finished = false;
  for (const e of events) {
    if (e.type === 'ball' && e.innings === innings && e.over === over) {
      started = true;
      runs += e.runs.total;
      if (e.legal) legal += 1;
      if (e.wickets.some((w) => isWicketKind(w.kind))) wicket = true;
      if (e.runs.batter === 4 || e.runs.batter === 6) boundary = true;
    } else if (started) {
      finished = true; // a later event: the over is behind us
      break;
    }
  }
  if (legal >= 6) finished = true;
  return { started, finished, runs, legalBalls: legal, wicket, boundary };
}

const bandFor = (runs, kind = 'early') => RUN_BANDS[kind].find((o) => runs >= o.min && runs <= o.max).id;

/** The right answer for each category given a finished over's outcome. */
export function answers(outcome, kind = 'early') {
  return { runs: bandFor(outcome.runs, kind), wicket: outcome.wicket ? 'yes' : 'no', boundary: outcome.boundary ? 'yes' : 'no' };
}

function verdictText(cat, choice, correct, outcome, kind = 'early') {
  const label = optionLabel(cat, choice, kind);
  const fact =
    cat === 'runs'
      ? `the over went for ${outcome.runs}`
      : cat === 'wicket'
        ? outcome.wicket ? 'a wicket fell' : 'no wicket fell'
        : outcome.boundary ? 'there was a boundary' : 'no boundary';
  return `${label}: ${correct ? 'right' : 'wrong'}, ${fact}.`;
}

/**
 * Settle locked calls against a finished over.
 * @returns {{ verdicts: Array, points: number }} one verdict per call made; points from correct ones only
 */
export function settleCalls(calls, outcome, probs, kind = 'early') {
  const right = answers(outcome, kind);
  const verdicts = [];
  let points = 0;
  for (const cat of categoriesFor(kind)) {
    const choice = calls[cat.id];
    if (!choice) continue;
    const correct = choice === right[cat.id];
    const pts = correct ? callPoints(probs[cat.id][choice]) : 0;
    points += pts;
    verdicts.push({ category: cat.id, choice, label: optionLabel(cat.id, choice, kind), correct, points: pts, text: verdictText(cat.id, choice, correct, outcome, kind) });
  }
  return { verdicts, points };
}

export const callCount = (calls) => Object.keys(calls).length;

/** A set of calls as display rows: question, chosen option, its probability and the points it would pay. */
export function callSummary(calls, probs, kind = 'early') {
  return categoriesFor(kind).filter((c) => calls[c.id]).map((c) => ({
    category: c.id,
    title: c.title,
    label: optionLabel(c.id, calls[c.id], kind),
    probability: probs[c.id][calls[c.id]],
    points: callPoints(probs[c.id][calls[c.id]]),
  }));
}

/**
 * How the room did on each question: calls = { [playerId]: { runs?, wicket?, boundary? } } for one over.
 * Counts only the people who called that question.
 * @returns {Record<string, { right: number, total: number }>}
 */
export function tallyCalls(calls = {}, outcome, kind = 'early') {
  const right = answers(outcome, kind);
  const tally = Object.fromEntries(categoriesFor(kind).map((c) => [c.id, { right: 0, total: 0 }]));
  for (const mine of Object.values(calls)) {
    for (const cat of categoriesFor(kind)) {
      if (!mine?.[cat.id]) continue;
      tally[cat.id].total += 1;
      if (mine[cat.id] === right[cat.id]) tally[cat.id].right += 1;
    }
  }
  return tally;
}

/** A settled history entry as a generic verdict: rows won or lost, and the total for the over. `tally` (optional) adds how many in the room were right. */
export function verdictView(entry, tally = null) {
  return {
    id: entry.id,
    title: `Over ${entry.over + 1} calls`,
    subtitle: `The over went for ${entry.runs}`,
    rows: entry.verdicts.map((v) => ({ key: v.category, label: v.label, text: v.text, won: v.correct, points: v.points, crowd: tally?.[v.category] ?? null })),
    total: entry.points,
    anyWon: entry.verdicts.some((v) => v.correct),
  };
}

export function createCallState() {
  return { processed: 0, window: null, pending: [], history: [], total: 0, skipped: null };
}

const idFor = (innings, over) => `${innings}-${over}`;

function lock(state) {
  const w = state.window;
  if (!w) return state;
  const pending = callCount(w.calls) > 0 ? [...state.pending, { id: w.id, innings: w.innings, over: w.over, calls: w.calls, kind: w.kind, probs: w.probs, lockAt: w.openedAt + w.seconds * 1000 }] : state.pending;
  return { ...state, window: null, pending };
}

function settlePending(state, events, probs, only) {
  let { pending, history, total } = state;
  const stillPending = [];
  for (const p of pending) {
    const outcome = overOutcome(events, p.innings, p.over);
    const ready = outcome.finished && (only ? only(p) : true);
    if (!ready) {
      stillPending.push(p);
      continue;
    }
    const s = settleCalls(p.calls, outcome, p.probs ?? probs, p.kind ?? 'early');
    total += s.points;
    history = [{ id: p.id, innings: p.innings, over: p.over, runs: outcome.runs, verdicts: s.verdicts, points: s.points, kind: p.kind ?? 'early' }, ...history].slice(0, RECENT_LIMIT);
  }
  return { ...state, pending: stillPending, history, total };
}

/** A new window for the over after `e`. Its odds come from the context: phase, wickets so far and innings. */
function openWindow(e, upTo, probs, now) {
  const over = e.over + 1;
  const ctx = overContext(upTo, e.innings, over);
  const kind = bandKind(over);
  return { id: idFor(e.innings, over), innings: e.innings, over, openedAt: now, seconds: WINDOW_SECONDS, calls: {}, kind, probs: typeof probs === 'function' ? probs(ctx) : probs };
}

/**
 * Advance the call engine over every event not yet seen.
 * @param {object} state from createCallState
 * @param {{ events: Array, probs: object | ((ctx) => object), now: number, maxOvers: number, blocked: boolean, fresh?: boolean }} input
 *   `blocked`: a duel is in progress, so no window opens (a prompt shows instead)
 *   `now`: when the over ended (a room passes the shared replay time so every phone agrees)
 *   `fresh` false: that moment is already past (someone joining late), so no window opens
 *   `opensBefore(n, innings)`: does Next Over Call open before over n (from 1) of that innings? Phase scheduling passes phases.js here
 */
export function stepCalls(state, { events, probs, now, maxOvers, blocked, fresh = true, opensBefore = () => true }) {
  let s = state;
  const legalByOver = new Map();
  // Rebuild legal counts for overs touched by new events from the whole log (cheap: one pass).
  for (let i = 0; i < s.processed; i++) {
    const e = events[i];
    if (e.type === 'ball' && e.legal) legalByOver.set(idFor(e.innings, e.over), (legalByOver.get(idFor(e.innings, e.over)) ?? 0) + 1);
  }
  for (let i = s.processed; i < events.length; i++) {
    const e = events[i];
    if (e.type === 'ball') {
      const id = idFor(e.innings, e.over);
      // The target over has started: calls lock.
      if (s.window && s.window.id === id) s = lock(s);
      if (e.legal) legalByOver.set(id, (legalByOver.get(id) ?? 0) + 1);
      if (e.legal && legalByOver.get(id) === 6) {
        const next = events[i + 1];
        const innEnds = next && (next.type === 'innings-end' || next.type === 'match-end');
        if (!innEnds && e.over + 1 < maxOvers) {
          const opens = opensBefore(e.over + 2, e.innings); // the over about to start, numbered from 1
          s = lock(s); // any earlier unlocked window ends here
          s = !fresh || !opens
            ? s
            : blocked
            ? { ...s, skipped: { id: idFor(e.innings, e.over + 1), innings: e.innings, over: e.over + 1 } }
            : { ...s, skipped: null, window: openWindow(e, events.slice(0, i + 1), probs, now) };
        }
      }
    }
  }
  s = { ...s, processed: events.length };
  return settlePending(s, events, probs);
}

/**
 * Reducer: 'events' (see stepCalls), 'choose' { category, choice } (tap again to clear),
 * 'lock' (the player locked their calls), 'expire' (countdown ended; same effect),
 * 'clear-skipped'.
 */
export function callReducer(state, action) {
  switch (action.type) {
    case 'events':
      return stepCalls(state, action);
    case 'choose': {
      if (!state.window) return state;
      const calls = { ...state.window.calls };
      if (calls[action.category] === action.choice) delete calls[action.category];
      else calls[action.category] = action.choice;
      return { ...state, window: { ...state.window, calls } };
    }
    case 'lock':
    case 'expire':
      return lock(state);
    case 'clear-skipped':
      return state.skipped ? { ...state, skipped: null } : state;
    case 'reset':
      // The Demo Tour jumped: settle locked calls whose over is already in the log, drop the rest, forget windows (the overs between were skipped), keep what was earned.
      return { ...(action.events ? settlePending(state, action.events, action.probs) : state), processed: action.processed, window: null, pending: [], skipped: null };
    default:
      return state;
  }
}
