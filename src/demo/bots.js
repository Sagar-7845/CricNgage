// The Demo room's four bot fans. Pure and deterministic: given the event log so far, `botReport`
// works out what every bot called (Toss Call, Star Picks, Next Over Call, Milestone Call, DRS
// Call, Captain's Call), what each call earned, and puts every award through the points ledger
// (`points/ledger.js`), exactly as a real player's would go. Nothing here touches Firebase.
//
// Randomness is seeded by bot and decision, so a bot always makes the same plausible choice at
// the same point of the match, and the numbers are the same after a Demo Tour jump.
import { isWicketKind, shortName } from '../match/cricsheet.js';
import { teamCode } from '../match/preferences.js';
import { createLedger, entriesOf, record, toRoomScore } from '../points/ledger.js';
import { settleToss } from '../match/toss.js';
import { starSummary } from '../match/starPicks.js';
import { windowKind } from '../match/phases.js';
import { generateCalls, decide, milestonePoints } from '../match/milestones.js';
import { categoriesFor, overContext, overOutcome, probabilities, bandKind, settleCalls } from '../match/overCall.js';
import { captainPoints, chaseState, eligibleBowlers, evaluateChoice, opensCaptain, realCaptainChoice } from '../match/captain.js';
import { allReviews, settleReview } from '../match/drs.js';
import { commitFor } from '../rooms/roomChallenge.js';

/** The four bots: two for each team (side 0 = the first team in the match info, 1 = the second). */
export const BOT_DEFS = [
  { id: 'bot-rohan', name: 'Rohan', side: 1, style: { callRate: 0.9, safe: 0.7, bold: 0.25, stands: 0.62 } },
  { id: 'bot-priya', name: 'Priya', side: 1, style: { callRate: 0.75, safe: 0.5, bold: 0.45, stands: 0.5 } },
  { id: 'bot-karthik', name: 'Karthik', side: 0, style: { callRate: 0.85, safe: 0.6, bold: 0.3, stands: 0.68 } },
  { id: 'bot-sneha', name: 'Sneha', side: 0, style: { callRate: 0.7, safe: 0.4, bold: 0.55, stands: 0.45 } },
];

/** The bots for a match: id, nickname such as "Rohan (bot, MI)", team and style. */
export const makeBots = (teams) => BOT_DEFS.map((b) => ({ ...b, team: teams[b.side], nickname: `${b.name} (bot, ${teamCode(teams[b.side])})`, bot: true }));

// ----- seeded randomness -----
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function rngFor(...parts) {
  let a = hash(parts.join('|'));
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sample = (rng, weights) => {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.length - 1;
};
const argmax = (xs) => xs.indexOf(Math.max(...xs));

// ----- the report -----

/**
 * What every bot did, from the log so far.
 * @param {Array} events   the match's events up to now
 * @param {{ info, bots, tossData, milestoneData, overOutcomes, captainModel, reviewData, overlay, simulated }} ctx
 * @returns {{ entries: Array, scores: object, calls: object, reviews: object, crowd: object, picks: object }}
 *   entries  ledger entries for every bot   scores  the same, as the room stores them: { botId: { entryId: {...} } }
 *   calls    Next Over Call calls by over id, then bot id (so verdicts can say how many in the room were right)
 *   reviews  DRS Call nodes by review id: hashed calls and their reveals (as a room's database would hold them)
 *   crowd    { [key]: { right, total } } for Milestone Call and Captain's Call verdict rows
 *   picks    each bot's Toss Call and Star Picks
 */
export function botReport(events, ctx) {
  const { info, bots, tossData, milestoneData, overOutcomes, captainModel, reviewData, overlay, simulated } = ctx;
  let ledger = createLedger();
  const calls = {};
  const reviews = {};
  const crowd = {};
  const picks = {};
  const ball = (upTo) => {
    for (let i = upTo - 1; i >= 0; i--) if (events[i].type === 'ball') return events[i].label;
    return '';
  };
  const award = (bot, feature, ref, points, reason, upTo, replace = false) => {
    ledger = record(ledger, { playerId: bot.id, feature, ref, points, reason, ball: ball(upTo), at: upTo }, { replace });
  };
  const tally = (key, right) => {
    const t = (crowd[key] ??= { right: 0, total: 0 });
    t.total += 1;
    if (right) t.right += 1;
  };
  const started = events.length > 0;

  // Toss Call and Star Picks: made before the match, settled as it starts and grows.
  for (const bot of bots) {
    const rng = rngFor(bot.id, 'prematch');
    const own = rng() < 0.6 ? bot.team : info.teams.find((t) => t !== bot.team);
    const squad = [...(info.players?.[bot.team] ?? []), ...(info.players?.[info.teams.find((t) => t !== bot.team)] ?? [])];
    const mine = info.players?.[bot.team] ?? [];
    const captain = mine.length ? mine[Math.floor(rng() * mine.length)] : null;
    const viceSquad = squad.filter((n) => n !== captain);
    const vice = viceSquad.length ? viceSquad[Math.floor(rng() * viceSquad.length)] : null;
    picks[bot.id] = { toss: { winner: own, decision: rng() < bot.style.safe ? 'field' : 'bat' }, star: { captain, vice } };
    if (!started) continue;
    if (info.toss && tossData) {
      for (const v of settleToss(picks[bot.id].toss, info.toss, tossData).verdicts) {
        if (v.correct) award(bot, 'toss', v.category, v.points, 'Toss Call', 1);
      }
    }
    award(bot, 'star', 'total', starSummary(picks[bot.id].star, events).total, 'Star Picks', events.length, true);
  }

  // Next Over Call, Milestone Call and Captain's Call, over by over.
  const legal = new Map();
  const overKey = (e) => `${e.innings}-${e.over}`;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.type !== 'ball' || !e.legal) continue;
    legal.set(overKey(e), (legal.get(overKey(e)) ?? 0) + 1);
    if (legal.get(overKey(e)) !== 6) continue;
    const next = events[i + 1];
    const completed = e.over + 1;
    if ((next && (next.type === 'innings-end' || next.type === 'match-end')) || completed >= info.overs) continue;
    const upTo = events.slice(0, i + 1);
    const id = `${e.innings}-${completed}`;
    const nextOver = completed + 1; // numbered from 1
    const teams = upTo.find((x) => x.type === 'innings-start' && x.innings === e.innings);

    if (windowKind(nextOver) === 'over' && overOutcomes) {
      const ctxOdds = overContext(upTo, e.innings, completed);
      const kind = bandKind(completed);
      const probs = probabilities(overOutcomes, ctxOdds);
      const outcome = overOutcome(events, e.innings, completed);
      for (const bot of bots) {
        const rng = rngFor(bot.id, 'over', id);
        const made = {};
        for (const cat of categoriesFor(kind)) {
          if (rng() > bot.style.callRate) continue;
          const ps = cat.options.map((o) => probs[cat.id][o.id]);
          const idx = rng() < bot.style.safe ? argmax(ps) : sample(rng, ps);
          made[cat.id] = cat.options[idx].id;
        }
        if (Object.keys(made).length === 0) continue;
        (calls[id] ??= {})[bot.id] = made;
        if (outcome.finished) {
          const s = settleCalls(made, outcome, probs, kind);
          award(bot, 'call', id, s.points, `Over ${completed + 1} calls`, i + 1);
        }
      }
    }

    if (windowKind(nextOver) === 'milestone' && milestoneData) {
      const list = generateCalls(upTo, e.innings, completed, milestoneData);
      for (const bot of bots) {
        const rng = rngFor(bot.id, 'milestone', id);
        for (const c of list) {
          if (rng() > bot.style.callRate) continue;
          const yes = rng() < c.chance + (rng() - 0.5) * 0.3;
          const d = decide(c.settle, events, e.innings);
          if (d === null) continue;
          const right = (d === 'yes') === yes;
          tally(c.id, right);
          if (right) award(bot, 'milestone', c.id, milestonePoints(yes ? c.chance : 1 - c.chance), 'Milestone Call', events.length);
        }
      }
    }

    if (captainModel && teams) {
      for (const bot of bots) {
        if (!opensCaptain(nextOver, e.innings, bot.team, events)) continue;
        const options = eligibleBowlers({ events: upTo, innings: e.innings, squad: info.players?.[teams.bowlingTeam] ?? [], model: captainModel, completed });
        if (options.length === 0) continue;
        const rng = rngFor(bot.id, 'captain', id);
        const rank = [...options].sort((a, b) => evaluateChoice(captainModel, a.name, null).expRuns - evaluateChoice(captainModel, b.name, null).expRuns);
        const choice = rng() < bot.style.safe ? rank[0] : options[Math.floor(rng() * options.length)];
        const out = overOutcome(events, e.innings, completed);
        const realName = realCaptainChoice(events, e.innings, completed);
        if (!out.finished || !realName) continue;
        // Judged exactly as the player's choice is: expected runs (first innings) or the chase state (second).
        const state = chaseState(upTo, e.innings, completed, info);
        const judged = captainPoints(evaluateChoice(captainModel, choice.name, state), evaluateChoice(captainModel, realName, state));
        award(bot, 'captain', `c-${id}`, judged.points, `Captain's Call, over ${completed + 1}`, i + 1);
        tally(`captain-c-${id}:captain`, judged.beat);
      }
    }
  }

  // DRS Call: every review (the real feed's, plus the Demo Tour's simulated ones when switched on).
  for (const r of allReviews(events, { overlay, simulated })) {
    const node = { startedAt: 0, calls: {}, reveals: {} };
    for (const bot of bots) {
      const rng = rngFor(bot.id, 'drs', r.id);
      if (rng() > bot.style.callRate + 0.1) continue;
      const choice = rng() < bot.style.stands ? 'stands' : 'overturned';
      const salt = `bot${Math.floor(rng() * 1e6).toString(36)}`;
      node.calls[bot.id] = { hash: commitFor(choice, salt), at: 0 };
      node.reveals[bot.id] = { choice, salt };
      const s = settleReview(r, choice, 1500 + rng() * 16000, reviewData);
      if (s.points > 0) award(bot, 'drs', r.id, s.points, `DRS Call at ${r.label}`, r.seq + 1);
    }
    reviews[r.id] = node;
  }

  const entries = entriesOf(ledger);
  const scores = {};
  for (const en of entries) (scores[en.playerId] ??= {})[en.id] = toRoomScore(en);
  return { entries, scores, calls, reviews, crowd, picks };
}

// ----- chat -----

const clamp = (s) => s.slice(0, 120);
const LINES = {
  wicket: ['{bowler} is on fire', 'Gone! {batter} has to walk', 'That is a big one, {batter} out', 'Yes! Pressure on now', 'Oh no, {batter} gone', 'What a ball from {bowler}', 'Did not see that coming'],
  six: ['{batter} has hit that out of the ground', 'Six! Massive', 'That is miles, {batter}', 'Floodlights are shaking', '{batter} is going big now'],
  four: ['Lovely shot from {batter}', 'Four more, that is class', 'Pure timing, {batter}'],
  fifty: ['Fifty for {batter}! Well played', '{batter} brings up the fifty', 'Great knock, {batter}'],
  dots: ['{bowler} is squeezing them here', 'Dot dot dot, tight bowling', 'Quiet over, the pressure is building'],
  over: ['Good over, that', '{n} off that over', 'Big over coming up, I can feel it'],
  review: ['Review? I think he is out', 'Surely not out, they will lose it', 'Hold your breath everyone', 'Ooh, this could go either way'],
  result: ['What a game!', 'Great match, thanks everyone', 'That was a proper contest'],
  tease: ['Bring it on', 'You are in trouble in the next over', 'My team has got this', 'Anyone else nervous?'],
};
const pickLine = (rng, key, vars) => {
  const list = LINES[key];
  return clamp(list[Math.floor(rng() * list.length)].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ''));
};

/**
 * The bots' chat about the ball just bowled: short, varied lines about what really happened,
 * and now and then an emoji reaction. Supporters cheer their own side and groan at the other's.
 * Returns [] for most balls. Deterministic for a given ball.
 * @returns {Array<{ botId, kind: 'user'|'reaction', text, delayMs }>}
 */
export function botChat(events, seq, bots, info) {
  const e = events[seq];
  if (!e) return [];
  const rng = rngFor('chat', seq);
  const out = [];
  const say = (bot, text, delayMs, kind = 'user') => out.push({ botId: bot.id, kind, text, delayMs });
  const supporters = (team) => bots.filter((b) => b.team === team);
  const against = (team) => bots.filter((b) => b.team !== team);
  const any = () => bots[Math.floor(rng() * bots.length)];
  const react = (bot, set) => say(bot, set[Math.floor(rng() * set.length)], 900 + Math.floor(rng() * 2500), 'reaction');
  if (e.type === 'innings-end') {
    say(any(), `${e.battingTeam} finish on ${e.runs} for ${e.wickets}`, 2200);
    return out;
  }
  if (e.type === 'match-end') {
    say(any(), pickLine(rng, 'result', {}), 2500);
    react(any(), ['👏', '🔥']);
    return out;
  }
  if (e.type !== 'ball') return [];
  const batting = events.find((x) => x.type === 'innings-start' && x.innings === e.innings)?.battingTeam;
  const bowling = info.teams.find((t) => t !== batting);
  const vars = { batter: shortName(e.batter), bowler: shortName(e.bowler), n: 0 };
  const out1 = e.wickets.some((w) => isWicketKind(w.kind));
  if (out1) {
    const happy = supporters(bowling);
    const sad = supporters(batting);
    if (happy.length) say(happy[Math.floor(rng() * happy.length)], pickLine(rng, 'wicket', vars), 1800 + Math.floor(rng() * 2500));
    if (sad.length && rng() < 0.7) react(sad[Math.floor(rng() * sad.length)], ['😬', '😮']);
    if (happy.length && rng() < 0.5) react(happy[Math.floor(rng() * happy.length)], ['🔥', '👏']);
  } else if (e.runs.batter === 6) {
    const happy = supporters(batting);
    if (happy.length) say(happy[Math.floor(rng() * happy.length)], pickLine(rng, 'six', vars), 1500 + Math.floor(rng() * 2500));
    if (rng() < 0.7) react(any(), ['🔥', '😮', '🏏']);
  } else if (e.runs.batter === 4 && rng() < 0.3) {
    const happy = supporters(batting);
    if (happy.length) say(happy[Math.floor(rng() * happy.length)], pickLine(rng, 'four', vars), 2000);
  } else if (e.review) {
    say(any(), pickLine(rng, 'review', vars), 1200);
  }
  // A fifty: the batter's total reaches 50 on this ball.
  if (e.runs.batter > 0) {
    let before = 0;
    for (let i = 0; i < seq; i++) if (events[i].type === 'ball' && events[i].innings === e.innings && events[i].batter === e.batter) before += events[i].runs.batter;
    if (before < 50 && before + e.runs.batter >= 50) {
      const happy = supporters(batting);
      if (happy.length) say(happy[Math.floor(rng() * happy.length)], pickLine(rng, 'fifty', vars), 2600);
    }
  }
  // The end of an over: a quiet or a big one, or a bit of banter.
  const next = events[seq + 1];
  if (e.legal && (!next || next.type !== 'ball' || next.over !== e.over)) {
    let runs = 0;
    let wickets = 0;
    for (const x of events.slice(0, seq + 1)) if (x.type === 'ball' && x.innings === e.innings && x.over === e.over) { runs += x.runs.total; wickets += x.wickets.length; }
    vars.n = runs;
    if (runs <= 3 && wickets === 0 && rng() < 0.6) say(supporters(bowling)[0] ?? any(), pickLine(rng, 'dots', vars), 2500);
    else if (runs >= 14 && rng() < 0.6) say(supporters(batting)[0] ?? any(), `${runs} off that over, lovely`, 2200);
    else if (rng() < 0.12) say(against(batting)[0] ?? any(), pickLine(rng, 'tease', vars), 3000);
  }
  return out;
}

/** A short reply to something the reviewer typed. */
export function botReply(text, bots, n) {
  const rng = rngFor('reply', text, n);
  const bot = bots[Math.floor(rng() * bots.length)];
  const lines = ['Ha, fair point', 'Agreed', 'We will see about that', 'Ooh, bold', 'Let us see the next over', 'Not sure about that one'];
  return { botId: bot.id, kind: 'user', text: lines[Math.floor(rng() * lines.length)], delayMs: 1500 };
}

/** The challenge a bot sends: a bot backing the other team, in their real role, with a modest claim. */
export function botChallengeClaim(moment) {
  return Math.max(2, moment.ballsRemaining + 1);
}
