// "Play the over": a duel that mirrors one real over. Pure functions over the event log.
//
// The user's role follows reality: if their team is bowling they bowl as the real bowler,
// otherwise (their team is batting) they bat as the real batter. The duel is one innings that
// lasts the balls left in the real over (moment.ballsRemaining, up to 6); the AI plays the
// other side. The real over is the benchmark.
import { isWicketKind } from './cricsheet.js';

/** @returns {'bowler' | 'batter'} the real role the user plays in a matchup moment */
export function roleFor(supportedTeam, moment) {
  return supportedTeam === moment.bowlingTeam ? 'bowler' : 'batter';
}

/** The duel side that bats: the user if they play the batter, otherwise the AI. */
export const batterSide = (role) => (role === 'batter' ? 'player' : 'ai');

/**
 * What the real over has produced so far, from the contest's first ball to the end of the over.
 * `runs` and `out` are the real batter's: runs off the bat against that bowler, and whether that
 * batter was dismissed, in this stretch. `finished` is true once the over (or the innings) is over.
 */
export function realOver(events, moment) {
  const window = [];
  let legal = 0;
  let finished = false;
  for (let i = moment.seq; i < events.length; i++) {
    const e = events[i];
    const inOver = e.type === 'ball' && e.innings === moment.innings && e.over === moment.over;
    if (!inOver) {
      finished = true; // a new over, the innings ending, or the match ending
      break;
    }
    window.push(e);
    if (e.legal) legal += 1;
  }
  if (legal >= moment.ballsRemaining) finished = true;

  const mine = window.filter((b) => b.batter === moment.batter && b.bowler === moment.bowler);
  const dismissal = window.flatMap((b) => b.wickets).find((w) => w.playerOut === moment.batter && isWicketKind(w.kind)) ?? null;
  return {
    balls: window,
    legalBalls: legal,
    expectedBalls: moment.ballsRemaining,
    finished,
    runs: mine.reduce((sum, b) => sum + b.runs.batter, 0),
    ballsFaced: mine.filter((b) => !b.extras.wides).length,
    out: dismissal !== null,
    dismissal: dismissal?.kind ?? null,
    overRuns: window.reduce((sum, b) => sum + b.runs.total, 0),
  };
}

/**
 * Settle the duel against the real over.
 *  - Bowler: win by taking a wicket, or by conceding fewer runs than the real batter scored off
 *    that bowler. Equal runs without a wicket is level.
 *  - Batter: lose if out. Otherwise win by scoring more than the real batter, level on equal.
 *
 * @param {'bowler' | 'batter'} role the user's role
 * @param {{ runs: number, out: boolean }} duel the duel's single innings
 * @param {{ runs: number }} real the real over's benchmark
 * @returns {{ result: 'win' | 'loss' | 'level', reason: string }}
 */
export function settleOver(role, duel, real) {
  if (role === 'bowler') {
    if (duel.out) return { result: 'win', reason: 'wicket' };
    if (duel.runs < real.runs) return { result: 'win', reason: 'fewer-runs' };
    if (duel.runs === real.runs) return { result: 'level', reason: 'equal-runs' };
    return { result: 'loss', reason: 'more-runs' };
  }
  if (duel.out) return { result: 'loss', reason: 'out' };
  if (duel.runs > real.runs) return { result: 'win', reason: 'more-runs' };
  if (duel.runs === real.runs) return { result: 'level', reason: 'equal-runs' };
  return { result: 'loss', reason: 'fewer-runs' };
}

/** The duel's single innings, from a finished 'over' format match. */
export const overInnings = (match) => match.innings[0];
