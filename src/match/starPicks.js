import { shortName } from './cricsheet.js';
// Star Picks: pick a captain and a vice-captain before the match; they score from the real
// ball-by-ball play. Pure functions over the event log. Points only.
//
// Scoring: 1 per run, +1 per four, +2 per six, +8 for reaching 30, +16 more for reaching 50,
// 25 per wicket (bowler credit), 8 per catch, run-out or stumping (for each fielder named).
// The captain earns 2x and the vice-captain 1.5x.
export const SCORING = { run: 1, four: 1, six: 2, thirty: 8, fifty: 16, wicket: 25, fielding: 8 };
export const MULTIPLIER = { captain: 2, vice: 1.5 };
/** A card for the chat when one ball is worth at least this much to a pick (after the multiplier). */
export const BIG_MOMENT = 12;

const FIELDING = { caught: 'catch', 'caught and bowled': 'catch', stumped: 'stumping', 'run out': 'runout' };

/**
 * What each ball earned each player, before multipliers.
 * @returns {Array<{ seq: number, label: string, player: string, points: number, kinds: string[] }>}
 */
export function gains(events) {
  const out = [];
  const runs = new Map(); // batter -> runs so far
  for (const e of events) {
    if (e.type !== 'ball') continue;
    const per = new Map();
    const add = (player, points, kind) => {
      if (!player) return;
      const g = per.get(player) ?? { seq: e.seq, label: e.label, player, points: 0, kinds: [] };
      g.points += points;
      g.kinds.push(kind);
      per.set(player, g);
    };
    const r = e.runs.batter;
    if (r > 0) {
      const before = runs.get(e.batter) ?? 0;
      const after = before + r;
      runs.set(e.batter, after);
      add(e.batter, r * SCORING.run, 'runs');
      if (r === 4) add(e.batter, SCORING.four, 'four');
      if (r === 6) add(e.batter, SCORING.six, 'six');
      if (before < 30 && after >= 30) add(e.batter, SCORING.thirty, 'thirty');
      if (before < 50 && after >= 50) add(e.batter, SCORING.fifty, 'fifty');
    }
    for (const w of e.wickets) {
      if (w.bowlerCredit) add(e.bowler, SCORING.wicket, 'wicket');
      const kind = FIELDING[w.kind];
      if (kind) for (const f of w.fielders) add(f, SCORING.fielding, kind);
    }
    out.push(...per.values());
  }
  return out;
}

/** Base (unmultiplied) points per player over the whole log. */
export function basePoints(events) {
  const m = new Map();
  for (const g of gains(events)) m.set(g.player, (m.get(g.player) ?? 0) + g.points);
  return m;
}

/**
 * Both picks' points so far.
 * @param {{ captain?: string, vice?: string }} picks
 * @returns {{ captain: object|null, vice: object|null, total: number }} total is rounded for the leaderboard
 */
export function starSummary(picks, events) {
  const base = basePoints(events);
  const one = (role) => {
    const name = picks?.[role];
    if (!name) return null;
    const b = base.get(name) ?? 0;
    return { role, name, base: b, multiplier: MULTIPLIER[role], points: b * MULTIPLIER[role] };
  };
  const captain = one('captain');
  const vice = one('vice');
  return { captain, vice, total: Math.round((captain?.points ?? 0) + (vice?.points ?? 0)) };
}

const PRIORITY = ['fifty', 'thirty', 'wicket', 'six', 'runout', 'stumping', 'catch', 'four'];
const VERB = {
  fifty: 'reaches 50',
  thirty: 'reaches 30',
  wicket: 'takes a wicket',
  six: 'hits a six',
  runout: 'effects a run out',
  stumping: 'completes a stumping',
  catch: 'takes a catch',
  four: 'hits a four',
};

/**
 * Big moments for the picks in `fresh` events: [{ key, role, name, points, text, seq, label }].
 * `text` has no player nickname; the caller puts "Sagar's" in front of it.
 */
export function bigMoments(picks, fresh) {
  const cards = [];
  for (const g of gains(fresh)) {
    for (const role of ['captain', 'vice']) {
      if (picks?.[role] !== g.player) continue;
      const points = g.points * MULTIPLIER[role];
      if (points < BIG_MOMENT) continue;
      const kind = PRIORITY.find((k) => g.kinds.includes(k)) ?? g.kinds[0];
      const shown = Number.isInteger(points) ? points : points.toFixed(1);
      cards.push({ key: `${g.seq}${role[0]}`, role, name: g.player, points, seq: g.seq, label: g.label, text: `${role === 'captain' ? 'captain' : 'vice-captain'} ${shortName(g.player)} ${VERB[kind] ?? 'scores'}: +${shown}` });
    }
  }
  return cards;
}

/** "14.5" style points: whole numbers plain, halves with one decimal. */
export const formatPoints = (p) => (Number.isInteger(p) ? String(p) : p.toFixed(1));
