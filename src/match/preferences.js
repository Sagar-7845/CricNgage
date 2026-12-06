// Small remembered choices, kept in localStorage (storage is injectable for tests).

export const TEAM_KEY = 'cricngage.team';
export const POINTS_KEY = 'cricngage.challenge-points';

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** The supported team, only if it is one of the teams in this match (else the user is asked again). */
export function loadTeam(teams, storage = defaultStorage()) {
  try {
    const team = storage?.getItem(TEAM_KEY);
    return teams.includes(team) ? team : null;
  } catch {
    return null;
  }
}

export function saveTeam(team, storage = defaultStorage()) {
  try {
    if (team === null) storage?.removeItem(TEAM_KEY);
    else storage?.setItem(TEAM_KEY, team);
  } catch {
    // remembering is best effort
  }
}

export function loadPoints(storage = defaultStorage()) {
  try {
    const p = JSON.parse(storage?.getItem(POINTS_KEY) ?? 'null');
    const ok = (n) => Number.isFinite(n) && n >= 0;
    return p && ok(p.you) && ok(p.opponent) ? { you: p.you, opponent: p.opponent } : { you: 0, opponent: 0 };
  } catch {
    return { you: 0, opponent: 0 };
  }
}

export function savePoints(points, storage = defaultStorage()) {
  try {
    storage?.setItem(POINTS_KEY, JSON.stringify(points));
  } catch {
    // remembering is best effort
  }
}

/** Short code and accent slug for a team name, e.g. "Chennai Super Kings" -> CSK. */
const TEAMS = {
  'Chennai Super Kings': { code: 'CSK', slug: 'csk' },
  'Mumbai Indians': { code: 'MI', slug: 'mi' },
};

export function teamCode(name) {
  return TEAMS[name]?.code ?? name.split(' ').map((w) => w[0]).join('').toUpperCase();
}

/** Slug used for the small neutral colour accent (see theme.css); unknown teams get 'default'. */
export function teamSlug(name) {
  return TEAMS[name]?.slug ?? 'default';
}
