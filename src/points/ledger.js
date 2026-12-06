// The points ledger: the ONE source of truth for points. Every feature records entries here;
// a player's total, the room leaderboard and the per-feature breakdown are all derived from the
// entries and nowhere else. Pure: no React, no storage, no network.
//
// An entry: { id, playerId, feature, points, ball, reason, at }
//   id        stable per award: `${feature}-${ref}-${playerId}`, so recording it twice changes nothing
//   feature   one of FEATURES
//   ball      the ball reference when it was earned, such as "14.3" ('' before the first ball)
//   reason    short text for the person ("Over 7 calls")
// Points only: nothing here is money, a prize or a redeemable reward.

/** Every feature that can earn points. New features are added here. */
export const FEATURES = [
  { id: 'toss', label: 'Toss Call' },
  { id: 'star', label: 'Star Picks' },
  { id: 'call', label: 'Next Over Call' },
  { id: 'milestone', label: 'Milestone Call' },
  { id: 'over', label: 'Play the over' },
  { id: 'challenge', label: 'Challenge' },
  { id: 'drs', label: 'DRS Call', onlyWhenEarned: true },
  { id: 'captain', label: "Captain's Call", onlyWhenEarned: true },
];
export const FEATURE_IDS = FEATURES.map((f) => f.id);
export const featureLabel = (id) => FEATURES.find((f) => f.id === id)?.label ?? id;

export const entryId = (feature, ref, playerId) => `${feature}-${ref}-${playerId}`;

/** Build a clean entry. Points are whole numbers and never negative. */
export function makeEntry({ playerId, feature, ref, points, ball = '', reason = '', at = 0 }) {
  return {
    id: entryId(feature, ref, playerId),
    playerId,
    feature,
    points: Math.max(0, Math.round(points)),
    ball: String(ball ?? ''),
    reason: String(reason ?? '').slice(0, 80),
    at,
  };
}

export const createLedger = () => ({ entries: {} });

/**
 * Record an entry. An id already there is left alone, unless `replace` is set (a running total
 * such as Star Picks, which is written again as it grows). Returns a new ledger.
 */
export function record(ledger, input, { replace = false } = {}) {
  const entry = makeEntry(input);
  if (entry.points <= 0 && !ledger.entries[entry.id]) return ledger;
  if (ledger.entries[entry.id] && !replace) return ledger;
  return { entries: { ...ledger.entries, [entry.id]: entry } };
}

export const entriesOf = (ledger) => Object.values(ledger.entries);

const sum = (list) => list.reduce((a, e) => a + e.points, 0);

/** A player's total: the sum of their entries. */
export const totalFor = (entries, playerId) => sum(entries.filter((e) => e.playerId === playerId));

/** A player's points per feature, in the order of FEATURES (DRS Call and Captain's Call only when they have points: not everyone gets them). */
export function breakdownFor(entries, playerId) {
  const mine = entries.filter((e) => e.playerId === playerId);
  return FEATURES.map((f) => ({ feature: f.id, label: f.label, points: sum(mine.filter((e) => e.feature === f.id)), optional: Boolean(f.onlyWhenEarned) })).filter((r) => !r.optional || r.points > 0);
}

/**
 * The leaderboard from entries. `members`: [{ id, nickname, team, online }]. People who earned
 * points but left still appear. Ranks are tie-aware; team totals add their members.
 * @returns {{ ranking: Array, teams: Array }}
 */
export function leaderboard(entries, members = [], teams = []) {
  const byId = new Map(members.map((m) => [m.id, m]));
  const ids = new Set([...byId.keys(), ...entries.map((e) => e.playerId)]);
  const rows = [...ids].map((id) => {
    const mine = entries.filter((e) => e.playerId === id);
    const bySource = Object.fromEntries(FEATURE_IDS.map((f) => [f, 0]));
    for (const e of mine) bySource[e.feature] = (bySource[e.feature] ?? 0) + e.points;
    const m = byId.get(id);
    return { id, nickname: m?.nickname ?? 'Player', team: m?.team ?? null, online: m?.online ?? false, total: sum(mine), bySource, awards: mine.length };
  });
  rows.sort((a, b) => b.total - a.total || a.nickname.localeCompare(b.nickname) || a.id.localeCompare(b.id));
  let rank = 0;
  const ranking = rows.map((r, i) => {
    if (i === 0 || r.total !== rows[i - 1].total) rank = i + 1;
    return { ...r, rank };
  });
  const teamRows = teams.map((team) => {
    const mine = ranking.filter((r) => r.team === team);
    return { team, total: sum(mine.map((r) => ({ points: r.total }))), players: mine.length };
  });
  return { ranking, teams: teamRows };
}

// ----- the room's database holds the same entries: scores/{playerId}/{entry id} -----

/** scores: { [playerId]: { [id]: { points, source, label, ball, at } } } as the room stores them. */
export function fromRoomScores(scores = {}) {
  const out = [];
  for (const [playerId, mine] of Object.entries(scores ?? {})) {
    for (const [id, e] of Object.entries(mine ?? {})) {
      if (!e || typeof e.points !== 'number') continue;
      out.push({ id, playerId, feature: e.source, points: Math.max(0, Math.round(e.points)), ball: e.ball ?? '', reason: e.label ?? '', at: e.at ?? 0 });
    }
  }
  return out;
}

/** An entry as the room stores it. */
export const toRoomScore = (e) => ({ points: e.points, source: e.feature, label: e.reason, ball: e.ball, at: e.at });
