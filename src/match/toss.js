// Toss Call: before the match, call who wins the toss and whether the winner bats or bowls.
// The real result is in the match file; the pay is 10 divided by the chance of each call.
// Points only. Pure.
export const WINNER_CHANCE = 0.5;
export const BASE_POINTS = 10;

export const DECISIONS = [
  { id: 'bat', label: 'Bat first' },
  { id: 'field', label: 'Bowl first' },
];
export const decisionLabel = (id) => DECISIONS.find((d) => d.id === id)?.label ?? id;

/** Share of IPL tosses where the winner chose this (data/ipl-toss.json: { matches, bat, field }). */
export const decisionShare = (data, decision) => data[decision] / data.matches;

/** What a right call would pay. */
export const winnerPoints = () => Math.round(BASE_POINTS / WINNER_CHANCE);
export const decisionPoints = (data, decision) => Math.round(BASE_POINTS / decisionShare(data, decision));

/**
 * Settle a toss call against the real toss.
 * @param {{ winner?: string, decision?: string }} calls what the player called (each part optional)
 * @param {{ winner: string, decision: string }} toss the real toss from the match file
 * @returns {{ verdicts: Array, points: number }}
 */
export function settleToss(calls, toss, data) {
  const verdicts = [];
  let points = 0;
  if (calls.winner) {
    const correct = calls.winner === toss.winner;
    const pts = correct ? winnerPoints() : 0;
    points += pts;
    verdicts.push({ category: 'winner', label: `${calls.winner} win the toss`, correct, points: pts, text: `${toss.winner} won the toss.` });
  }
  if (calls.decision) {
    const correct = calls.decision === toss.decision;
    const pts = correct ? decisionPoints(data, calls.decision) : 0;
    points += pts;
    verdicts.push({ category: 'decision', label: decisionLabel(calls.decision), correct, points: pts, text: `${toss.winner} chose to ${toss.decision === 'bat' ? 'bat' : 'bowl'} first.` });
  }
  return { verdicts, points };
}

/** A settled toss call as a generic verdict for CallVerdict. */
export function tossVerdict(settled, toss) {
  return {
    id: 'toss',
    title: 'Toss Call',
    subtitle: `${toss.winner} won the toss and chose to ${toss.decision === 'bat' ? 'bat' : 'bowl'}`,
    rows: settled.verdicts.map((v) => ({ key: v.category, label: v.label, text: v.text, won: v.correct, points: v.points })),
    total: settled.points,
    anyWon: settled.verdicts.some((v) => v.correct),
    totalLabel: 'Toss Call',
  };
}
