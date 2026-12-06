// Moments worth acting on, detected from the event log. Pure functions plus a small
// immutable engine state so each moment fires once.
//
//   matchup        a notable bowler-batter contest starts:
//                    - the match's leading wicket-taker so far bowling to its top scorer so far, or
//                    - a bowler who has dismissed that batter before (earlier in this log, or in
//                      earlier matches when head-to-head history is supplied)
//   quiet          the last 12 legal balls of the innings produced fewer than 10 runs and no wicket
//                  (at most once per 12 legal balls, so one long lull is one moment)
//   innings-break  the first innings has ended
//
// "So far" keeps it honest for a live feed: no knowledge of balls not yet bowled.

import { isWicketKind } from './cricsheet.js';
import { playerStats } from './stats.js';

export const QUIET_BALLS = 12;
export const QUIET_MAX_RUNS = 10; // fewer than this
/** A batter needs at least this many runs to count as the match's top scorer. */
export const MIN_TOP_SCORE = 15;

/** Previous ball in the same innings before index i, or null. */
function previousBall(events, i) {
  for (let j = i - 1; j >= 0; j--) {
    const e = events[j];
    if (e.type === 'innings-start') return null;
    if (e.type === 'ball') return e;
  }
  return null;
}

/** The innings-start event that governs events[i]. */
function inningsStartFor(events, i) {
  for (let j = i; j >= 0; j--) if (events[j].type === 'innings-start') return events[j];
  return null;
}

/** Legal balls already bowled in the same over before events[i]. */
function legalBeforeInOver(events, i) {
  const ball = events[i];
  let n = 0;
  for (let j = i - 1; j >= 0; j--) {
    const e = events[j];
    if (e.type !== 'ball' || e.innings !== ball.innings || e.over !== ball.over) break;
    if (e.legal) n += 1;
  }
  return n;
}

/**
 * Why the contest starting at events[i] is notable, or null.
 * Also records the teams and `ballsRemaining`: how many legal balls of this over are left,
 * counting from this ball (up to 6), which is how long "Play the over" lasts.
 * `history` is optional prior head-to-head: { dismissals: { "bowler|batter": count } }.
 */
export function matchupAt(events, i, history = null) {
  const ball = events[i];
  if (ball?.type !== 'ball') return null;
  const prev = previousBall(events, i);
  if (prev && prev.bowler === ball.bowler && prev.batter === ball.batter) return null; // contest already running

  const { batters, bowlers, dismissals } = playerStats(events, i);
  const reasons = [];

  let maxWickets = 0;
  for (const b of bowlers.values()) maxWickets = Math.max(maxWickets, b.wickets);
  let maxRuns = 0;
  for (const b of batters.values()) maxRuns = Math.max(maxRuns, b.runs);
  const bowlerWickets = bowlers.get(ball.bowler)?.wickets ?? 0;
  const batterRuns = batters.get(ball.batter)?.runs ?? 0;
  if (maxWickets >= 1 && bowlerWickets === maxWickets && maxRuns >= MIN_TOP_SCORE && batterRuns === maxRuns) {
    reasons.push({ kind: 'leaders', wickets: bowlerWickets, runs: batterRuns });
  }

  const key = `${ball.bowler}|${ball.batter}`;
  const inLog = dismissals.get(key) ?? 0;
  const before = history?.dismissals?.[key] ?? 0;
  if (inLog + before > 0) reasons.push({ kind: 'nemesis', inMatch: inLog, before });

  if (reasons.length === 0) return null;
  const start = inningsStartFor(events, i);
  return {
    bowler: ball.bowler,
    batter: ball.batter,
    innings: ball.innings,
    over: ball.over,
    label: ball.label,
    seq: ball.seq,
    battingTeam: start.battingTeam,
    bowlingTeam: start.bowlingTeam,
    ballsRemaining: Math.max(1, Math.min(6, 6 - legalBeforeInOver(events, i))),
    reasons,
  };
}

/** Runs and wickets in the last QUIET_BALLS legal balls of the innings, up to and including events[i]. */
export function recentSpell(events, i) {
  let legal = 0;
  let runs = 0;
  let wickets = 0;
  for (let j = i; j >= 0 && legal < QUIET_BALLS; j--) {
    const e = events[j];
    if (e.type === 'innings-start') break;
    if (e.type !== 'ball') continue;
    runs += e.runs.total;
    wickets += e.wickets.filter((w) => isWicketKind(w.kind)).length;
    if (e.legal) legal += 1;
  }
  return { legal, runs, wickets };
}

export function isQuietAt(events, i) {
  if (events[i]?.type !== 'ball') return false;
  const s = recentSpell(events, i);
  return s.legal === QUIET_BALLS && s.runs < QUIET_MAX_RUNS && s.wickets === 0;
}

export function createTriggerState() {
  return { processed: 0, firedPairs: [], quietCooldown: 0 };
}

/**
 * Process any events not yet seen. Returns the new state and the moments that fired,
 * oldest first. Calling it again with the same log fires nothing new.
 */
export function stepTriggers(state, events, history = null) {
  const fired = [];
  let { firedPairs, quietCooldown } = state;

  for (let i = state.processed; i < events.length; i++) {
    const e = events[i];

    if (e.type === 'ball') {
      const m = matchupAt(events, i, history);
      const pair = m && `${m.innings}|${m.bowler}|${m.batter}`;
      if (m && !firedPairs.includes(pair)) {
        firedPairs = [...firedPairs, pair];
        fired.push({ id: `matchup-${e.seq}`, type: 'matchup', ...m });
      }

      if (e.legal && quietCooldown > 0) quietCooldown -= 1;
      if (quietCooldown === 0 && isQuietAt(events, i)) {
        const s = recentSpell(events, i);
        fired.push({ id: `quiet-${e.seq}`, type: 'quiet', seq: e.seq, innings: e.innings, label: e.label, runs: s.runs, balls: s.legal });
        quietCooldown = QUIET_BALLS;
      }
    }

    if (e.type === 'innings-start') quietCooldown = 0;

    if (e.type === 'innings-end' && e.innings === 1) {
      fired.push({ id: `break-${e.seq}`, type: 'innings-break', seq: e.seq, battingTeam: e.battingTeam, runs: e.runs, wickets: e.wickets, target: e.runs + 1 });
    }
  }

  return { state: { processed: events.length, firedPairs, quietCooldown }, fired };
}
