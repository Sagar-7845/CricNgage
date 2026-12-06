// The room leaderboard: every award is its own entry (so writes never collide), summed here. Pure.

export const SOURCES = ['over', 'challenge', 'call', 'milestone', 'toss', 'star'];

/** Points a Play the over verdict earns in a room (a win, or level). */
export const OVER_WIN_POINTS = 10;
export const OVER_LEVEL_POINTS = 3;
export const overPoints = (result) => (result === 'win' ? OVER_WIN_POINTS : result === 'level' ? OVER_LEVEL_POINTS : 0);

/** A stable key per award, so repeating a write changes nothing. */
export const awardKey = (source, ref, playerId) => `${source}-${ref}-${playerId}`;

export const cleanAward = (a) => ({ points: Math.max(0, Math.round(a.points)), source: a.source, label: String(a.label ?? '').slice(0, 80), at: a.at ?? 0 });

/**
 * scores: { [playerId]: { [key]: { points, source, label, at } } }
 * members: list from memberList (id, nickname, team). Players who earned points but left still appear.
 * @returns {{ ranking: Array, teams: Array }} ranking sorted by points then name; ranks tie-aware
 */
export function aggregate(scores = {}, members = [], teams = []) {
  const byId = new Map(members.map((m) => [m.id, m]));
  const ids = new Set([...byId.keys(), ...Object.keys(scores)]);
  const rows = [...ids].map((id) => {
    const entries = Object.values(scores[id] ?? {});
    const bySource = Object.fromEntries(SOURCES.map((s) => [s, 0]));
    let total = 0;
    for (const e of entries) {
      total += e.points;
      bySource[e.source] = (bySource[e.source] ?? 0) + e.points;
    }
    const m = byId.get(id);
    return { id, nickname: m?.nickname ?? 'Player', team: m?.team ?? null, online: m?.online ?? false, total, bySource, awards: entries.length };
  });
  rows.sort((a, b) => b.total - a.total || a.nickname.localeCompare(b.nickname) || a.id.localeCompare(b.id));
  let rank = 0;
  const ranking = rows.map((r, i) => {
    if (i === 0 || r.total !== rows[i - 1].total) rank = i + 1;
    return { ...r, rank };
  });
  const teamRows = teams.map((team) => {
    const mine = ranking.filter((r) => r.team === team);
    return { team, total: mine.reduce((s, r) => s + r.total, 0), players: mine.length };
  });
  return { ranking, teams: teamRows };
}

export const topThree = (ranking) => ranking.slice(0, 3);
