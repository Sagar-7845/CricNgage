// DRS Call: when a review starts, players call "Decision stands" or "Overturned" within 20
// seconds. Pure functions: review sources (the real feed, or the Demo Tour's simulated overlay),
// pricing with time decay, settlement and the call window as a reducer. Points only.
//
// Vocabulary: a review has an on-field call ('out' or 'not-out') and a final decision. The
// outcome is 'stands' (final = on-field) or 'overturned' (final is the other one).
import { isWicketKind } from './cricsheet.js';

export const REVIEW_SECONDS = 20;
/** Calls in the first 5 seconds earn full points; after that the points fall linearly to half at the lock. */
export const FULL_POINTS_SECONDS = 5;
export const MIN_DECAY = 0.5;
export const CHOICES = [
  { id: 'stands', label: 'Decision stands' },
  { id: 'overturned', label: 'Overturned' },
];
export const choiceLabel = (id) => CHOICES.find((c) => c.id === id)?.label ?? id;
export const decisionText = (final) => (final === 'out' ? 'OUT' : 'NOT OUT');
export const onFieldText = (call) => (call === 'out' ? 'Out' : 'Not out');
const flip = (call) => (call === 'out' ? 'not-out' : 'out');

/** 1 for the first 5 seconds, then falling linearly to 0.5 at the lock (20 seconds). */
export function decay(elapsedMs) {
  const s = elapsedMs / 1000;
  if (s <= FULL_POINTS_SECONDS) return 1;
  if (s >= REVIEW_SECONDS) return MIN_DECAY;
  return 1 - (1 - MIN_DECAY) * ((s - FULL_POINTS_SECONDS) / (REVIEW_SECONDS - FULL_POINTS_SECONDS));
}

/** The share of IPL reviews with this outcome (data/ipl-reviews.json). */
export const outcomeShare = (data, outcome) => data[outcome] / (data.stands + data.overturned);

/** Full points for a right call: 10 divided by the historical share of that outcome. */
export const basePoints = (data, outcome) => 10 / outcomeShare(data, outcome);

/** Points for a right call made `elapsedMs` after the review started. */
export const drsPoints = (data, outcome, elapsedMs) => Math.round(basePoints(data, outcome) * decay(elapsedMs));

/** The innings' teams, from the innings-start event. */
export function inningsTeams(events, innings) {
  const s = events.find((e) => e.type === 'innings-start' && e.innings === innings);
  return s ? { batting: s.battingTeam, bowling: s.bowlingTeam } : null;
}

/** The first ball position at or after `seq` is where the review sits. A review normalised from a feed ball. */
function build({ id, e, reviewedBy, onField, outcome, simulated, extra = {} }) {
  const final = outcome === 'stands' ? onField : flip(onField);
  return {
    id,
    seq: e.seq,
    innings: e.innings,
    label: e.label,
    batter: e.batter,
    bowler: e.bowler,
    reviewedBy,
    onField,
    final,
    outcome,
    simulated,
    ...extra,
  };
}

/**
 * The review on the ball at `seq`, if any, from the real feed: Cricsheet's `review` field says
 * who reviewed and whether it was upheld (changed) or struck down (kept). A batting side only
 * reviews an out call, a bowling side only a not-out call.
 */
export function realReview(events, seq) {
  const e = events[seq];
  if (!e || e.type !== 'ball' || !e.review) return null;
  const teams = inningsTeams(events, e.innings);
  if (!teams) return null;
  const onField = e.review.by === teams.batting ? 'out' : 'not-out';
  return build({ id: `r-${e.innings}-${e.seq}`, e, reviewedBy: e.review.by, onField, outcome: e.review.decision === 'upheld' ? 'overturned' : 'stands', simulated: false });
}

/** The simulated review on the ball at `seq` (Demo Tour only), or null. It never touches the log. */
export function simulatedReview(events, seq, overlay) {
  const e = events[seq];
  if (!e || e.type !== 'ball') return null;
  const o = overlay?.reviews?.find((r) => r.seq === seq);
  if (!o || o.innings !== e.innings || o.label !== e.label || o.batter !== e.batter || o.bowler !== e.bowler) return null;
  return build({ id: `s-${o.innings}-${o.seq}`, e, reviewedBy: o.reviewedBy, onField: o.onField, outcome: o.outcome, simulated: true, extra: { kind: o.kind } });
}

/** The review (real first, then simulated if the overlay is on) at a position, or null. */
export function reviewAt(events, seq, { overlay = null, simulated = false } = {}) {
  return realReview(events, seq) ?? (simulated ? simulatedReview(events, seq, overlay) : null);
}

/** Every review in a log, in order (for the timeline and tests). */
export function allReviews(events, options) {
  const out = [];
  for (let i = 0; i < events.length; i++) {
    const r = reviewAt(events, i, options);
    if (r) out.push(r);
  }
  return out;
}

/** The pop-up's lines. */
export function prompt(r) {
  return {
    title: `Review pending: ${r.batter} vs ${r.bowler}`,
    onField: `On-field call: ${r.onField ? onFieldText(r.onField) : 'not reported yet'}`,
    by: `Reviewed by ${r.reviewedBy ?? 'not reported yet'}`,
  };
}

/** Settle one call. Returns { choice, correct, points } (points 0 for a wrong call or none). */
export function settleReview(review, choice, elapsedMs, data) {
  if (!choice) return { choice: null, correct: false, points: 0 };
  const correct = choice === review.outcome;
  return { choice, correct, points: correct ? drsPoints(data, review.outcome, elapsedMs) : 0 };
}

/** A settled review as the generic verdict pop-up. `crowd` is { right, total } in a room. */
export function verdictView(entry, crowd = null) {
  return {
    id: entry.id,
    title: 'DRS Call',
    subtitle: `${decisionText(entry.review.final)}: ${entry.review.batter}`,
    rows: [
      {
        key: 'drs',
        label: `${choiceLabel(entry.choice)}${entry.review.simulated ? ' (simulated review)' : ''}`,
        text: entry.text,
        won: entry.correct,
        points: entry.points,
        crowd,
      },
    ],
    total: entry.points,
    anyWon: entry.correct,
    totalLabel: 'DRS Call',
  };
}

export function createDrsState() {
  return { processed: 0, current: null, history: [], total: 0, skipped: null, released: [] };
}

/**
 * Advance over events not yet seen: the first ball with a review opens the window (unless it is
 * stale or a duel is on). The ball stays held back (`held`) until the decision is shown.
 * @param {{ events: Array, now: number, blocked: boolean, fresh?: boolean, find: (events, seq) => object|null, wasPlaying?: boolean }} input
 */
export function stepDrs(state, { events, now, blocked, fresh = true, find, wasPlaying = false }) {
  let s = state;
  for (let i = s.processed; i < events.length; i++) {
    if (s.current) break; // one review at a time; the replay is paused while it runs
    const review = find(events, i);
    if (!review) continue;
    if (!fresh || blocked) {
      s = { ...s, skipped: { id: review.id }, released: [...s.released, review.id] };
      continue;
    }
    s = { ...s, skipped: null, current: { id: review.id, review, openedAt: now, seconds: REVIEW_SECONDS, choice: null, choiceAt: null, phase: 'open', wasPlaying }, processed: i + 1 };
    return s;
  }
  return { ...s, processed: s.current ? s.processed : events.length };
}

/** Reducer: 'events' (see stepDrs), 'choose' { choice, at }, 'lock' (or 'expire'), 'reveal' { data }, 'finish', 'reset', 'clear-skipped'. */
export function drsReducer(state, action) {
  const c = state.current;
  switch (action.type) {
    case 'events':
      return stepDrs(state, action);
    case 'start': {
      // A review opened from outside the log (the fan button in a room): the ball is already shown.
      if (c || state.history.some((h) => h.review.id === action.review.id)) return state;
      return { ...state, skipped: null, current: { id: action.review.id, review: action.review, openedAt: action.now, seconds: REVIEW_SECONDS, choice: null, choiceAt: null, phase: 'open', wasPlaying: Boolean(action.wasPlaying) } };
    }
    case 'retime':
      // A room: the server's start time replaces the local estimate, so the lock matches the database rule.
      return c && c.phase === 'open' ? { ...state, current: { ...c, openedAt: action.openedAt } } : state;
    case 'choose': {
      if (!c || c.phase !== 'open') return state;
      const clear = c.choice === action.choice;
      return { ...state, current: { ...c, choice: clear ? null : action.choice, choiceAt: clear ? null : action.at } };
    }
    case 'lock':
    case 'expire':
      return c && c.phase === 'open' ? { ...state, current: { ...c, phase: 'scan' } } : state;
    case 'reveal': {
      if (!c || c.phase !== 'scan') return state;
      if (c.review.outcome === null) {
        // A fan-button review the feed never decided: nothing to settle, so calls are cancelled and nobody scores.
        return { ...state, released: [...state.released, c.id], current: { ...c, phase: 'reveal', entry: { id: `drs-${c.id}`, review: c.review, choice: null, correct: false, points: 0, void: true, text: 'The feed did not report a decision for this review. Calls cancelled.' } } };
      }
      const elapsed = c.choiceAt === null ? 0 : Math.max(0, c.choiceAt - c.openedAt);
      const r = settleReview(c.review, c.choice, elapsed, action.data);
      const text = r.correct
        ? `Right: the decision ${c.review.outcome === 'stands' ? 'stood' : 'was overturned'}.`
        : `The decision ${c.review.outcome === 'stands' ? 'stood' : 'was overturned'}.`;
      const entry = { id: `drs-${c.id}`, review: c.review, choice: r.choice, correct: r.correct, points: r.points, text };
      return {
        ...state,
        current: { ...c, phase: 'reveal', entry },
        released: [...state.released, c.id],
        history: r.choice ? [entry, ...state.history].slice(0, 8) : state.history,
        total: state.total + r.points,
      };
    }
    case 'finish':
      return { ...state, current: null };
    case 'clear-skipped':
      return state.skipped ? { ...state, skipped: null } : state;
    case 'reset':
      // The Demo Tour jumped: forget the review in progress; reviews in the skipped overs are not offered.
      return { ...state, processed: action.processed, current: null, skipped: null, released: [] };
    default:
      return state;
  }
}

/**
 * The review whose ball must stay out of the scoreboard (and every engine) so the decision is not
 * given away: a review on the newest ball that has not been released yet. Worked out from the log
 * itself, in the same render the ball arrives, so nothing ever sees the ball early. Reviews that
 * come from outside the log (the fan button) hold nothing.
 */
export function heldReview(feedEvents, find, state) {
  for (let i = feedEvents.length - 1; i >= 0; i--) {
    if (feedEvents[i].type !== 'ball') continue;
    const r = find(feedEvents, i);
    return r && !state.released.includes(r.id) ? r : null;
  }
  return null;
}

/** How a final decision shows on the log: a wicket the batter is out for. Used by tests to check the overlay. */
export function ballIsOut(e) {
  return e.wickets.some((w) => isWicketKind(w.kind));
}

/**
 * How the room did, from the database node `reviews/{id}`: calls are hashes written before the
 * lock, reveals after it. A reveal counts only if it matches its hash.
 * @param {{ calls?: object, reveals?: object }} node
 * @param {(choice: string, salt: string) => string} commitFor
 */
export function tallyReview(node, outcome, commitFor) {
  let right = 0;
  let total = 0;
  for (const [pid, rev] of Object.entries(node?.reveals ?? {})) {
    const call = node?.calls?.[pid];
    if (!rev || !call || commitFor(rev.choice, rev.salt) !== call.hash) continue;
    if (!CHOICES.some((c) => c.id === rev.choice)) continue;
    total += 1;
    if (rev.choice === outcome) right += 1;
  }
  return { right, total };
}

/** Milliseconds between heartbeats: slow at the start of the window, fast as the lock approaches. */
export const SLOW_BEAT_MS = 1100;
export const FAST_BEAT_MS = 380;
export function beatPeriod(elapsedMs, seconds = REVIEW_SECONDS) {
  const p = Math.max(0, Math.min(1, elapsedMs / (seconds * 1000)));
  return Math.round(SLOW_BEAT_MS - (SLOW_BEAT_MS - FAST_BEAT_MS) * p);
}
