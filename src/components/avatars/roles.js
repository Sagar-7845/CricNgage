// Player roles for the avatars, worked out from the balls already bowled (the match file has no
// role labels). Pure, so it works the same on a live feed.
//  bat | ball | allround | gloves   (a player who has not appeared yet has no role)
import { shortName } from '../../match/cricsheet.js';

const ALLROUND_MIN_BALLS = 6;

/** @returns {Map<string, 'bat'|'ball'|'allround'|'gloves'>} */
export function rolesFromEvents(events) {
  const batted = new Map();
  const bowled = new Map();
  const keepers = new Set();
  for (const e of events) {
    if (e.type !== 'ball') continue;
    if (e.legal) {
      batted.set(e.batter, (batted.get(e.batter) ?? 0) + 1);
      bowled.set(e.bowler, (bowled.get(e.bowler) ?? 0) + 1);
    } else {
      batted.set(e.batter, batted.get(e.batter) ?? 0);
      bowled.set(e.bowler, bowled.get(e.bowler) ?? 0);
    }
    for (const w of e.wickets) if (w.kind === 'stumped') for (const f of w.fielders) keepers.add(f);
  }
  const roles = new Map();
  const names = new Set([...batted.keys(), ...bowled.keys(), ...keepers]);
  for (const n of names) {
    const bat = batted.get(n) ?? 0;
    const ball = bowled.get(n) ?? 0;
    if (keepers.has(n)) roles.set(n, 'gloves');
    else if (bat >= ALLROUND_MIN_BALLS && ball >= ALLROUND_MIN_BALLS) roles.set(n, 'allround');
    else if (ball > bat) roles.set(n, 'ball');
    else if (bat > 0) roles.set(n, 'bat');
  }
  return roles;
}

/** "SV Samson" -> "SS"; "Bumrah" -> "B"; two letters at most. */
export function initials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  const first = parts[0].match(/^[A-Z]{1,3}$/) ? parts[0].slice(0, 1) : parts[0][0];
  return (first + parts.at(-1)[0]).toUpperCase();
}

/** Which team a player is in (from the match's squads), or null. */
export function teamOfPlayer(info, name) {
  for (const [team, list] of Object.entries(info?.players ?? {})) if (list.includes(name)) return team;
  return null;
}

export const displayName = shortName;
