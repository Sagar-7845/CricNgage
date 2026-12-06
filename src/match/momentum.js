// The momentum ribbon: the chasing side's win chance after every ball of the second innings, from
// the trained model (`winProbability` in captain.js). In the first innings there is no ribbon.
// Pure; it only reads balls already shown.
import { isWicketKind } from './cricsheet.js';
import { winProbability } from './captain.js';

export const SWING = 0.1;

/**
 * @returns null in the first innings or before the match, otherwise
 *  { chasing, defending, p, series: [{ balls, p }], swing }  where p is the chasing side's win chance 0..1
 *  and swing is p now minus p six legal balls ago.
 */
export function momentum(events, info, model) {
  let start = null;
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].type === 'innings-start') {
      start = events[i];
      break;
    }
  }
  if (!start?.target || !model?.winProbability) return null;
  const total = (start.target.overs ?? info.overs) * 6;
  let runs = 0;
  let wickets = 0;
  let legal = 0;
  const series = [{ balls: 0, p: winProbability(model, { needed: start.target.runs, ballsLeft: total, wicketsInHand: 10 }) }];
  for (const e of events) {
    if (e.type !== 'ball' || e.innings !== start.innings) continue;
    runs += e.runs.total;
    wickets += e.wickets.filter((w) => isWicketKind(w.kind)).length;
    if (e.legal) legal += 1;
    series.push({ balls: legal, p: winProbability(model, { needed: start.target.runs - runs, ballsLeft: total - legal, wicketsInHand: 10 - wickets }) });
  }
  const now = series[series.length - 1];
  const back = [...series].reverse().find((s) => s.balls <= now.balls - 6) ?? series[0];
  return { chasing: start.battingTeam, defending: start.bowlingTeam, p: now.p, series, swing: now.p - back.p };
}

/** Did the win chance swing by more than 10 points over the last over? */
export const swung = (m) => Boolean(m) && Math.abs(m.swing) > SWING;
