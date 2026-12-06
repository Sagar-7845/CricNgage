// Rank changes and the team tug-of-war, derived from the leaderboard. Pure.

/** { id: rank } for a ranking. */
export const ranksOf = (ranking) => Object.fromEntries(ranking.map((r) => [r.id, r.rank]));

/**
 * Compare the previous ranks with the ranking now. A positive number means moved up that many
 * places; players who were not there before get 0.
 * @returns {Record<string, number>}
 */
export function rankDeltas(prev, ranking) {
  const out = {};
  for (const r of ranking) out[r.id] = prev && r.id in prev ? prev[r.id] - r.rank : 0;
  return out;
}

/**
 * Each team's share of the tug-of-war bar, in percent, in the order given. With no points it is
 * an even split; each side keeps at least `floor` percent so a leader never hides the other.
 */
export function tugShares(teams, floor = 8) {
  const total = teams.reduce((s, t) => s + t.total, 0);
  if (teams.length === 0) return [];
  if (total <= 0) return teams.map(() => 100 / teams.length);
  const raw = teams.map((t) => (t.total / total) * 100);
  const clamped = raw.map((v) => Math.max(floor, v));
  const sum = clamped.reduce((s, v) => s + v, 0);
  return clamped.map((v) => (v / sum) * 100);
}
