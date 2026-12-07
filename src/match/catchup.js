// Catch-up Moments: which things that happened since a given ball are worth replaying, ranked by
// impact. Pure, and computed only from balls already shown, so it works on a live feed.
//
// A moment: { id, kind, seq, pos, impact, innings, label, data }
//   kind    wicket | hundred | fifty | six | four | over | swing | review | room
//   seq     the event (ball) it lands on        pos   innings * 1000 + legal balls, for the gap rule
//   data    plain facts for the card and the caption (match data only: no personal details)
import { isWicketKind, shortName } from './cricsheet.js';
import { winProbability } from './captain.js';
import { scoreboard } from './stats.js';
import { featureLabel } from '../points/ledger.js';

export const SECONDS_PER_MOMENT = 4.5;
export const MIN_MOMENTS = 8;
export const MAX_MOMENTS = 12;
/** Two picked moments in one innings are at least this many legal balls apart (one over). */
export const MIN_GAP_BALLS = 6;
export const SWING = 0.1;
/** Overs from this index (0-based) are the death overs, 16 to 20. */
const DEATH = 15;

const make = (kind, e, pos, impact, data) => ({ id: `${kind}-${e.seq}`, kind, seq: e.seq, pos, impact, innings: e.innings, label: e.label, data });

/**
 * Every moment in the log with its impact, in match order.
 * @param opts.model     the captain model (for win-chance swings)
 * @param opts.reviews   reviews as listed by `allReviews` (real, and simulated in the Demo Tour)
 * @param opts.room      room moments from `roomMoments`
 */
export function candidateMoments(events, info, { model = null, reviews = [], room = [] } = {}) {
  const out = [];
  const reviewBySeq = new Map(reviews.map((r) => [r.seq, r]));
  const overs = new Map(); // `${innings}-${over}` -> { runs, wickets, last, pos, e }
  const startOf = new Map();
  for (const e of events) if (e.type === 'innings-start') startOf.set(e.innings, e);
  const state = new Map(); // innings -> { legal, runs, wickets, batters }
  const probAt = new Map(); // seq -> chasing win chance

  for (const e of events) {
    if (e.type !== 'ball') continue;
    const s = state.get(e.innings) ?? { legal: 0, runs: 0, wickets: 0, batters: new Map() };
    state.set(e.innings, s);
    const before = s.batters.get(e.batter) ?? 0;
    s.batters.set(e.batter, before + e.runs.batter);
    s.runs += e.runs.total;
    const wk = e.wickets.filter((w) => isWicketKind(w.kind));
    s.wickets += wk.length;
    if (e.legal) s.legal += 1;
    const pos = e.innings * 1000 + s.legal;
    const after = before + e.runs.batter;
    const death = e.over >= DEATH;

    if (wk.length) {
      const w = wk[0];
      const out_ = w.playerOut ?? e.batter;
      const made = out_ === e.batter ? after : s.batters.get(out_) ?? 0;
      out.push(make('wicket', e, pos, 60 + Math.min(25, Math.round(made / 2)) + (death ? 10 : 0), { player: out_, bowler: e.bowler, how: w.kind, made }));
    }
    if (before < 100 && after >= 100) out.push(make('hundred', e, pos, 95, { player: e.batter, bowler: e.bowler }));
    else if (before < 50 && after >= 50) out.push(make('fifty', e, pos, 70, { player: e.batter, bowler: e.bowler }));
    if (e.runs.batter === 6) out.push(make('six', e, pos, 35 + (death ? 25 : 0), { player: e.batter, bowler: e.bowler }));
    else if (e.runs.batter === 4 && death) out.push(make('four', e, pos, 25, { player: e.batter, bowler: e.bowler }));
    const rv = reviewBySeq.get(e.seq);
    if (rv) out.push(make('review', e, pos, 55, { player: rv.batter, bowler: rv.bowler, reviewedBy: rv.reviewedBy, onField: rv.onField, final: rv.final, outcome: rv.outcome, simulated: Boolean(rv.simulated) }));

    const key = `${e.innings}-${e.over}`;
    const o = overs.get(key) ?? { runs: 0, wickets: 0 };
    o.runs += e.runs.total;
    o.wickets += wk.length;
    o.e = e;
    o.pos = pos;
    o.bowler = e.bowler;
    overs.set(key, o);

    const start = startOf.get(e.innings);
    if (model?.winProbability && start?.target) {
      probAt.set(e.seq, { p: winProbability(model, { needed: start.target.runs - s.runs, ballsLeft: (start.target.overs ?? info.overs) * 6 - s.legal, wicketsInHand: 10 - s.wickets }), chasing: start.battingTeam, defending: start.bowlingTeam });
    }
  }

  // overs of 15 or more, and win-chance swings over one over (second innings)
  let prevOver = null;
  for (const [key, o] of overs) {
    const [inn] = key.split('-').map(Number);
    if (o.runs >= 15) out.push(make('over', o.e, o.pos, 30 + (o.runs - 15) * 3, { runs: o.runs, wickets: o.wickets, bowler: o.bowler, over: o.e.over + 1 }));
    const now = probAt.get(o.e.seq);
    const before = prevOver && prevOver.inn === inn ? prevOver.p : startP(model, startOf.get(inn), info);
    if (now && before != null) {
      const delta = now.p - before;
      if (Math.abs(delta) > SWING) {
        const toward = delta > 0 ? now.chasing : now.defending;
        out.push(make('swing', o.e, o.pos, 40 + Math.round(Math.abs(delta) * 100), { toward, points: Math.round(Math.abs(delta) * 100), chance: Math.round((delta > 0 ? now.p : 1 - now.p) * 100) }));
      }
    }
    prevOver = now ? { inn, p: now.p } : null;
  }

  for (const r of room) out.push(r);
  return out.sort((a, b) => a.seq - b.seq || b.impact - a.impact);
}

function startP(model, start, info) {
  if (!model?.winProbability || !start?.target) return null;
  return winProbability(model, { needed: start.target.runs, ballsLeft: (start.target.overs ?? info.overs) * 6, wicketsInHand: 10 });
}

/**
 * The best moments in match order, one over never dominating: highest impact first, skipping any
 * within `gap` legal balls of one already picked in the same innings. If that leaves fewer than
 * `min`, a second pass with a gap of 2 balls fills up to `min`. At most `limit`.
 */
export function rankMoments(cands, { limit = MAX_MOMENTS, min = MIN_MOMENTS, gap = MIN_GAP_BALLS } = {}) {
  const sorted = [...cands].sort((a, b) => b.impact - a.impact || a.seq - b.seq);
  const picked = [];
  const far = (m, g) => picked.every((p) => Math.abs(p.pos - m.pos) >= g && p.id !== m.id);
  for (const m of sorted) if (picked.length < limit && far(m, gap)) picked.push(m);
  if (picked.length < min) for (const m of sorted) if (picked.length < min && !picked.includes(m) && far(m, 2)) picked.push(m);
  return picked.sort((a, b) => a.seq - b.seq);
}

/** Moments since a ball (exclusive) and up to what has been shown, ranked. */
export function momentsSince(events, info, sinceSeq, opts = {}) {
  const head = events.length - 1;
  const all = candidateMoments(events, info, opts).filter((m) => m.seq > sinceSeq && m.seq <= head);
  return rankMoments(all, opts.rank);
}

/** The "about M seconds" in the prompt. */
export const catchUpSeconds = (n) => Math.max(1, Math.round(n * SECONDS_PER_MOMENT));

/** Add the score at each moment's ball. */
export function withScores(moments, events, info) {
  return moments.map((m) => {
    const sb = scoreboard(events.slice(0, m.seq + 1), info);
    return { ...m, score: sb.started ? { team: sb.battingTeam, runs: sb.runs, wickets: sb.wickets, overs: sb.overs, target: sb.target, need: sb.need } : null };
  });
}

/**
 * Room moments from the points ledger entries: a big correct call, a Challenge won, and the lead
 * changing hands. `ball` on an entry is a label such as "14.3"; entries without one are skipped.
 * @param nameOf playerId -> nickname (stays on this device: it is never sent for a caption)
 */
export function roomMoments(entries, events, nameOf = (id) => id) {
  const seqOf = (label) => {
    for (let i = events.length - 1; i >= 0; i--) if (events[i].type === 'ball' && events[i].label === label) return i;
    return -1;
  };
  const posOf = (seq) => {
    const e = events[seq];
    let legal = 0;
    for (let i = 0; i <= seq; i++) if (events[i].type === 'ball' && events[i].innings === e.innings && events[i].legal) legal += 1;
    return e.innings * 1000 + legal;
  };
  const timed = entries.map((en) => ({ en, seq: en.ball ? seqOf(en.ball) : -1 })).filter((x) => x.seq >= 0).sort((a, b) => a.seq - b.seq);
  const out = [];
  const mk = (sub, x, impact, data) => {
    const e = events[x.seq];
    return { id: `room-${sub}-${x.en.id}`, kind: 'room', seq: x.seq, pos: posOf(x.seq), impact, innings: e.innings, label: e.label, data: { sub, ...data } };
  };
  for (const x of timed) {
    const { en } = x;
    if (en.feature === 'challenge' && en.points > 0) out.push(mk('challenge', x, 50, { name: nameOf(en.playerId), points: en.points }));
    else if (['call', 'milestone', 'drs', 'captain', 'toss'].includes(en.feature) && en.points >= 30) out.push(mk('bigcall', x, Math.min(60, 30 + Math.round(en.points / 2)), { name: nameOf(en.playerId), points: en.points, feature: featureLabel(en.feature) }));
  }
  const totals = new Map();
  let leader = null;
  for (const x of timed) {
    totals.set(x.en.playerId, (totals.get(x.en.playerId) ?? 0) + x.en.points);
    const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]);
    const top = ranked[0];
    const clear = ranked.length === 1 || top[1] > ranked[1][1];
    if (clear && top[1] > 0 && top[0] !== leader) {
      if (leader !== null) out.push(mk('lead', x, 55, { name: nameOf(top[0]), points: top[1] }));
      leader = top[0];
    }
  }
  return out;
}

/** The player's short name for a card. */
export const nameOf = (full) => shortName(full ?? '');

/** Away from the tab for longer than this, we offer a catch-up when you come back. */
export const AWAY_MS = 2 * 60 * 1000;
export const shouldCatchUp = (awayMs) => Number.isFinite(awayMs) && awayMs > AWAY_MS;

/** "You missed N moments. Catch up in about M seconds?" */
export const promptText = (n) => `You missed ${n} moment${n === 1 ? '' : 's'}. Catch up in about ${catchUpSeconds(n)} seconds?`;

/** Every moment worth listing on the Moments page (impact 25 or more), in match order, each with its score. */
export function listMoments(events, info, opts = {}) {
  const all = candidateMoments(events, info, opts).filter((m) => m.impact >= 25 && m.seq <= events.length - 1);
  return withScores(all, events, info);
}
