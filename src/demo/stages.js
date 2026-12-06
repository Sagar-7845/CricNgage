// Demo Tour stages, anchors and timeline markers. Pure functions over the match's event log.
// A position is a count of events: the log up to there is what has been "bowled".
//
// A stage is { id, label, anchor(ctx) -> position, features }. To add DRS Call or Captain's Call,
// add an entry to STAGES (and a step in tour.js): nothing else needs to change.
import { isWicketKind } from '../match/cricsheet.js';
import { phaseNow } from '../match/phases.js';
import { createTriggerState, stepTriggers } from '../match/triggers.js';

/** The next position at or after `p` where a ball is due (so a ball and its markers never split). */
export function snap(source, p) {
  let q = Math.max(0, Math.min(source.length, Math.round(p)));
  if (q > 0) while (q < source.length && source[q].type !== 'ball') q += 1;
  return q;
}

/** Index of the last ball in the log, or 0. Rebuilding engines from here re-reads that ball. */
export function lastBallIndex(events) {
  for (let i = events.length - 1; i >= 0; i--) if (events[i].type === 'ball') return i;
  return 0;
}

/** The position just after an over's 6th legal ball (where Next Over or Milestone Call is due). */
export function overEnd(source, innings, over) {
  let legal = 0;
  for (let i = 0; i < source.length; i++) {
    const e = source[i];
    if (e.type === 'ball' && e.innings === innings && e.over === over && e.legal) {
      legal += 1;
      if (legal === 6) return snap(source, i + 1);
    }
  }
  return source.length;
}

/** The position after a given event type (for example the end of an innings). */
function afterEvent(source, type, innings) {
  const i = source.findIndex((e) => e.type === type && (innings === undefined || e.innings === innings));
  return i < 0 ? source.length : snap(source, i + 1);
}

/**
 * Timeline markers: wickets, reviews and matchup moments, each at the position just after it.
 * `history` is the head-to-head data the moments use (feed.history).
 * @returns {Array<{ type: 'wicket'|'review'|'matchup', position: number, label: string, text: string }>}
 */
export function markers(source, history = null, reviews = []) {
  const out = [];
  let state = createTriggerState();
  for (let i = 0; i < source.length; i++) {
    const e = source[i];
    if (e.type !== 'ball') continue;
    const position = snap(source, i + 1);
    if (e.wickets.some((w) => isWicketKind(w.kind))) out.push({ type: 'wicket', position, label: e.label, text: `Wicket at ${e.label}` });
    const r = stepTriggers(state, source.slice(0, i + 1), history);
    state = r.state;
    for (const m of r.fired) if (m.type === 'matchup') out.push({ type: 'matchup', position, label: e.label, text: `Matchup at ${e.label}`, moment: m });
  }
  // Reviews come from the real feed, or the Demo Tour's simulated overlay when it is on.
  for (const r of reviews) out.push({ type: 'review', position: snap(source, r.seq + 1), label: r.label, text: `${r.simulated ? 'Simulated review' : 'Review'} at ${r.label}` });
  return out.sort((a, b) => a.position - b.position);
}

const firstMarker = (ms, type) => ms.find((m) => m.type === type) ?? null;

/**
 * The review stage: the first review, which is the first simulated review while the overlay is on
 * (this match has no real ones). With no review at all it stops at the first wicket, the kind of
 * moment a review would be asked for.
 */
export function reviewAnchor(ms) {
  return (firstMarker(ms, 'review') ?? firstMarker(ms, 'wicket'))?.position ?? 0;
}

/** The matchup moment the tour plays: the first one in the middle overs, else the first of all. */
export function tourMatchup(ms) {
  const all = ms.filter((m) => m.type === 'matchup');
  const inMiddle = all.find((m) => {
    const over = Number(m.label.split('.')[0]);
    return over >= 6 && over <= 14;
  });
  return inMiddle ?? all[0] ?? null;
}

export const STAGES = [
  { id: 'prematch', label: 'Pre-match', anchor: () => 0, features: ['toss', 'star'] },
  { id: 'powerplay', label: 'Powerplay', anchor: ({ source }) => overEnd(source, 1, 0), features: ['call'] },
  { id: 'middle', label: 'Middle overs', anchor: ({ source }) => overEnd(source, 1, 5), features: ['milestone', 'over', 'challenge'] },
  { id: 'death', label: 'Death overs', anchor: ({ source }) => overEnd(source, 1, 14), features: ['captain', 'call'] }, // Captain's Call opens first for the bowling side's fans
  { id: 'review', label: 'Review moment', anchor: ({ ms }) => reviewAnchor(ms), features: ['drs'] },
  { id: 'break', label: 'Innings break', anchor: ({ source }) => afterEvent(source, 'innings-end', 1), features: [] },
  { id: 'result', label: 'Result', anchor: ({ source }) => source.length, features: [] },
];

/** Every stage with its position for this match. */
export function stagePositions(source, ms) {
  return STAGES.map((s) => ({ id: s.id, label: s.label, features: s.features, position: s.anchor({ source, ms }) }));
}

/**
 * The stage to highlight at a position: the one whose anchor it is exactly, otherwise the phase
 * being played (pre-match, powerplay, middle, death, innings break, result).
 */
export function stageAt(events, position, stages, info) {
  const exact = stages.find((s) => s.position === position && s.id !== 'prematch');
  if (exact) return exact.id;
  if (position === 0 || events.length === 0) return 'prematch';
  if (events.some((e) => e.type === 'match-end')) return 'result';
  const last = events[events.length - 1];
  if (last.type === 'innings-end' || last.type === 'innings-start') return 'break';
  const lastBall = events[lastBallIndex(events)];
  const innings2NotStarted = lastBall.innings === 1 && events.some((e) => e.type === 'innings-end' && e.innings === 1);
  if (innings2NotStarted) return 'break';
  const legal = events.filter((e) => e.type === 'ball' && e.innings === lastBall.innings && e.legal).length;
  return phaseNow(legal).id;
}
