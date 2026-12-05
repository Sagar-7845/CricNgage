// Compare a framed Matchup Duel with what actually happened in that contest. Pure.
import { shortName } from './cricsheet.js';

/**
 * @param duelMatch   the finished duel (from game/duel.js)
 * @param playerSide  'batter' | 'bowler': which real player the user played as
 * @param real        contestSummary() of the real contest
 * @param finished    whether the real contest is over (batter out, innings or match over)
 */
export function compareContest({ duelMatch, playerSide, real, finished }) {
  const batterSide = playerSide === 'batter' ? 'player' : 'ai';
  const inn = duelMatch.innings.find((i) => i.batter === batterSide);
  const duel = { runs: inn.runs, balls: inn.balls.length, out: inn.out };
  const bowler = shortName(real.bowler);
  const batter = shortName(real.batter);
  const soFar = finished ? '' : ' so far';

  const lines = [];
  if (real.balls === 0) {
    lines.push(`${bowler} has not bowled a legal ball to ${batter} in the real match yet.`);
  } else {
    const sr = (r, b) => (b === 0 ? 0 : (r / b) * 100);
    const duelSr = sr(duel.runs, duel.balls);
    const realSr = sr(real.runs, real.balls);
    if (Math.abs(duelSr - realSr) < 10) lines.push(`Your duel ran at almost the real scoring rate.`);
    else if (duelSr > realSr) lines.push(`Your ${batter} scored faster than the real one${soFar}.`);
    else lines.push(`The real ${batter} scored faster than yours${soFar}.`);
  }

  if (duel.out && real.dismissed) lines.push(`${bowler} got ${batter} in both.`);
  else if (duel.out) lines.push(`${bowler} got ${batter} in your duel; in the real match ${batter} ${finished ? 'survived' : 'is still in'}.`);
  else if (real.dismissed) lines.push(`${batter} survived your duel, but ${bowler} got ${batter} in the real match (${real.dismissal}).`);
  else lines.push(`${batter} survived ${bowler} in both${soFar}.`);

  return { duel, real: { runs: real.runs, balls: real.balls, out: real.dismissed }, lines, finished };
}
