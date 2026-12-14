// The rank ladder. Every threshold lives here and nowhere else.
//
// Which points: your guest's points on the server, the sum of your rows in the server's points
// ledger across every room (Next Over Call and Milestone Call answers in rooms that use the
// server). Points earned only on this device (solo play, Toss Call, Star Picks and so on) are
// not on the server, so they do not count towards the rank.

export const RANKS = [
  { name: 'Net Bowler', min: 0 },
  { name: 'Opener', min: 50 },
  { name: 'Middle Order', min: 150 },
  { name: 'Finisher', min: 300 },
  { name: 'Captain', min: 600 },
  { name: 'Legend', min: 1000 },
];

/** Your rank for a points total, the next one up and how many points it needs. */
export function rankFor(points) {
  const total = Math.max(0, Math.floor(Number(points) || 0));
  let index = 0;
  while (index + 1 < RANKS.length && total >= RANKS[index + 1].min) index += 1;
  const next = RANKS[index + 1] ?? null;
  return { ...RANKS[index], points: total, next, toNext: next ? next.min - total : 0 };
}
