// Room membership: who is online, grouped by team, and who hosts. Pure.

/** members: { [id]: { nickname, team, joinedAt } }, presence: { [id]: true } */
export function memberList(members = {}, presence = {}) {
  return Object.entries(members)
    .map(([id, m]) => ({ id, nickname: m.nickname, team: m.team, joinedAt: m.joinedAt ?? 0, online: Boolean(presence?.[id]) }))
    .sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
}

/** Members grouped by team, in the order of `teams`; online first within a team. */
export function groupByTeam(list, teams) {
  return teams.map((team) => ({
    team,
    members: list.filter((m) => m.team === team).sort((a, b) => Number(b.online) - Number(a.online) || a.joinedAt - b.joinedAt),
  }));
}

/**
 * Who should host. The current host keeps it while online. Otherwise the member who joined
 * earliest and is online takes over. Null when nobody is online.
 */
export function pickHost(list, hostId) {
  const current = list.find((m) => m.id === hostId);
  if (current?.online) return hostId;
  return list.find((m) => m.online)?.id ?? null;
}

/** Should `me` claim host control now? Only the member who would be picked does. */
export function shouldClaimHost(list, hostId, meId) {
  const next = pickHost(list, hostId);
  return next === meId && next !== hostId;
}
