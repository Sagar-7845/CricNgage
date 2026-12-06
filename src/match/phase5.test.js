import { describe, expect, it } from 'vitest';
import tossData from '../data/ipl-toss.json';
import milestoneData from '../data/ipl-milestones.json';
import matchJson from '../data/ipl-1529276.json';
import { parseCricsheet } from './cricsheet.js';
import { MILESTONE_STARTS, phaseFor, phaseNow, windowKind } from './phases.js';
import { createCallState, callReducer, probabilities } from './overCall.js';
import overData from '../data/ipl-next-over.json';
import { decisionPoints, settleToss, tossVerdict, winnerPoints } from './toss.js';
import { BIG_MOMENT, basePoints, bigMoments, formatPoints, gains, starSummary } from './starPicks.js';
import { createMilestoneState, decide, generateCalls, inningsState, milestonePoints, milestoneReducer, optionsFor, totalChance } from './milestones.js';

let seq = 0;
const ball = (innings, over, o = {}) => {
  const { runs = 0, bat = runs, legal = true, batter = 'A', nonStriker = 'B', bowler = 'Z', wickets = [] } = o;
  return { type: 'ball', seq: seq++, innings, over, legal, label: `${over}.1`, batter, nonStriker, bowler, runs: { batter: bat, extras: runs - bat, total: runs }, extras: {}, wickets };
};
const wk = (playerOut, kind = 'bowled', fielders = []) => ({ playerOut, kind, bowlerCredit: !['run out'].includes(kind), fielders });
const start = (innings = 1, team = 'Reds') => ({ type: 'innings-start', seq: seq++, innings, battingTeam: team });
const end = (innings) => ({ type: 'innings-end', seq: seq++, innings });
/** `n` full overs, each with `per` runs spread on the first ball (batter A). */
function overs(innings, from, n, per = 8, extra = {}) {
  const out = [];
  for (let o = from; o < from + n; o++) {
    out.push(ball(innings, o, { runs: per, ...extra }));
    for (let i = 0; i < 5; i++) out.push(ball(innings, o, { runs: 0, ...extra }));
  }
  return out;
}
const index = (events) => events.map((e, i) => ({ ...e, seq: i }));

describe('phase scheduling', () => {
  it('names the phases by over number', () => {
    expect(phaseFor(1).label).toBe('Powerplay');
    expect(phaseFor(6).label).toBe('Powerplay');
    expect(phaseFor(7).label).toBe('Middle overs');
    expect(phaseFor(15).label).toBe('Middle overs');
    expect(phaseFor(16).label).toBe('Death overs');
    expect(phaseFor(20).label).toBe('Death overs');
  });
  it('follows the over being bowled', () => {
    expect(phaseNow(0).id).toBe('powerplay');
    expect(phaseNow(35).id).toBe('powerplay');
    expect(phaseNow(36).id).toBe('middle');
    expect(phaseNow(90).id).toBe('death');
  });
  it('opens Next Over Call in overs 2 to 6 and 16 to 20, Milestone Call before 7, 10 and 13', () => {
    const kinds = Array.from({ length: 20 }, (_, i) => windowKind(i + 1));
    expect(kinds.slice(1, 6)).toEqual(['over', 'over', 'over', 'over', 'over']);
    expect(MILESTONE_STARTS).toEqual([7, 10, 13]);
    for (const n of MILESTONE_STARTS) expect(windowKind(n)).toBe('milestone');
    for (const n of [8, 9, 11, 12, 14, 15]) expect(windowKind(n)).toBeNull();
    for (const n of [16, 17, 18, 19, 20]) expect(windowKind(n)).toBe('over');
  });
  it('Next Over Call only opens where the schedule says', () => {
    const probs = probabilities(overData);
    const events = index([start(), ...overs(1, 0, 20)]);
    const opened = [];
    let state = createCallState();
    for (let i = 1; i <= events.length; i++) {
      state = callReducer(state, { type: 'events', events: events.slice(0, i), probs, now: 1, maxOvers: 20, blocked: false, opensBefore: (n) => windowKind(n) === 'over' });
      if (state.window && !opened.includes(state.window.over + 1)) opened.push(state.window.over + 1);
    }
    expect(opened).toEqual([2, 3, 4, 5, 6, 16, 17, 18, 19, 20]); // none after over 20: the innings ends
  });
});

describe('Toss Call settlement', () => {
  const real = { winner: 'Mumbai Indians', decision: 'field' };
  it('prices the winner at 10 / 0.5 and the decision at 10 / its historical share', () => {
    expect(winnerPoints()).toBe(20);
    expect(decisionPoints({ matches: 100, bat: 40, field: 60 }, 'field')).toBe(17);
    expect(decisionPoints({ matches: 100, bat: 40, field: 60 }, 'bat')).toBe(25);
  });
  it('the shipped toss data covers every match', () => {
    expect(tossData.bat + tossData.field).toBe(tossData.matches);
    expect(tossData.field).toBeGreaterThan(tossData.bat);
  });
  it('pays only right calls and the two parts are independent', () => {
    const s = settleToss({ winner: 'Chennai Super Kings', decision: 'field' }, real, tossData);
    expect(s.verdicts.map((v) => v.correct)).toEqual([false, true]);
    expect(s.points).toBe(decisionPoints(tossData, 'field'));
    const both = settleToss({ winner: 'Mumbai Indians', decision: 'field' }, real, tossData);
    expect(both.points).toBe(20 + decisionPoints(tossData, 'field'));
    expect(settleToss({}, real, tossData).points).toBe(0);
  });
  it('builds a verdict for the pop-up', () => {
    const v = tossVerdict(settleToss({ winner: 'Mumbai Indians', decision: 'bat' }, real, tossData), real);
    expect(v.anyWon).toBe(true);
    expect(v.rows).toHaveLength(2);
    expect(v.total).toBe(20);
  });
  it('the match file has a real toss to settle against', () => {
    const { info } = parseCricsheet(matchJson);
    expect(info.toss).toEqual({ decision: 'field', winner: 'Mumbai Indians' });
  });
});

describe('Star Picks scoring', () => {
  it('scores runs, boundaries and bonuses', () => {
    const e = index([start(), ball(1, 0, { runs: 1 }), ball(1, 0, { runs: 4 }), ball(1, 0, { runs: 6 })]);
    expect(basePoints(e).get('A')).toBe(1 + (4 + 1) + (6 + 2));
  });
  it('adds 8 at 30 and 16 more at 50, once each', () => {
    const e = index([start(), ...Array.from({ length: 4 }, () => ball(1, 0, { runs: 6 })), ...Array.from({ length: 4 }, () => ball(1, 1, { runs: 6 })), ball(1, 1, { runs: 1 })]);
    // 8 sixes and a single = 49 runs; one more ball takes it past 50
    const to49 = basePoints(e).get('A');
    expect(to49).toBe(49 + 8 * 2 + 8); // runs, six bonuses, the 30 bonus
    const e2 = index([...e, ball(1, 2, { runs: 1 }), ball(1, 2, { runs: 1 })]);
    expect(basePoints(e2).get('A') - to49).toBe(2 + 16);
  });
  it('gives 25 for a wicket and 8 per catch, stumping and run-out', () => {
    const e = index([
      start(),
      ball(1, 0, { wickets: [wk('C', 'caught', ['F1'])] }),
      ball(1, 0, { wickets: [wk('D', 'stumped', ['KP'])] }),
      ball(1, 0, { wickets: [wk('E', 'run out', ['F2', 'F3'])] }),
      ball(1, 0, { wickets: [wk('G', 'bowled')] }),
    ]);
    const p = basePoints(e);
    expect(p.get('Z')).toBe(25 * 3); // caught, stumped, bowled; the run-out is not the bowler's
    expect(p.get('F1')).toBe(8);
    expect(p.get('KP')).toBe(8);
    expect(p.get('F2')).toBe(8);
    expect(p.get('F3')).toBe(8);
  });
  it('applies 2x to the captain and 1.5x to the vice-captain', () => {
    const e = index([start(), ball(1, 0, { runs: 6, batter: 'Cap' }), ball(1, 0, { runs: 1, batter: 'Vice' })]);
    const s = starSummary({ captain: 'Cap', vice: 'Vice' }, e);
    expect(s.captain.points).toBe(16);
    expect(s.vice.points).toBe(1.5);
    expect(s.total).toBe(18); // 17.5 rounded
    expect(formatPoints(s.vice.points)).toBe('1.5');
    expect(formatPoints(16)).toBe('16');
  });
  it('totals nothing without picks', () => {
    expect(starSummary({}, index([start(), ball(1, 0, { runs: 6 })])).total).toBe(0);
  });
  it('posts a card for a big moment, with the multiplied points', () => {
    const e = index([start(), ball(1, 0, { runs: 6, batter: 'SV Samson' }), ball(1, 0, { runs: 1, batter: 'SV Samson' })]);
    const cards = bigMoments({ captain: 'SV Samson' }, e);
    expect(cards).toHaveLength(1);
    expect(cards[0].text).toBe('captain Samson hits a six: +16');
    expect(cards[0].points).toBeGreaterThanOrEqual(BIG_MOMENT);
    expect(bigMoments({ vice: 'SV Samson' }, e)[0].text).toBe('vice-captain Samson hits a six: +12');
    expect(bigMoments({ captain: 'Other' }, e)).toEqual([]);
  });
  it('is read from the real match without error', () => {
    const { events } = parseCricsheet(matchJson);
    const g = gains(events);
    expect(g.length).toBeGreaterThan(100);
    const top = [...basePoints(events).entries()].sort((a, b) => b[1] - a[1])[0];
    expect(top[1]).toBeGreaterThan(40);
  });
});

describe('Milestone Call', () => {
  const data = milestoneData;
  it('prices by 10 divided by the chance, within bounds', () => {
    expect(milestonePoints(0.5)).toBe(20);
    expect(milestonePoints(0.25)).toBe(40);
    expect(milestonePoints(0.001)).toBe(200); // never more than 10 / 0.05
  });
  it('the archive tables are sensible', () => {
    expect(data.batter50[40][0] / data.batter50[40][1]).toBeGreaterThan(data.batter50[26][0] / data.batter50[26][1]);
    expect(totalChance(data, 6, 0, 0)).toBeCloseTo(1);
    expect(totalChance(data, 6, 0, 30)).toBeGreaterThan(totalChance(data, 6, 0, 60));
  });
  it('builds 2 or 3 relevant calls from the live state', () => {
    // Over 1 to 6: A makes 30 of 50 off the bat, B 0; no wicket; partnership 50 is already beyond, so use 40.
    const e = index([start(), ...overs(1, 0, 5, 6, { batter: 'A', nonStriker: 'B' }), ball(1, 5, { runs: 8, bat: 8, batter: 'A' }), ...Array.from({ length: 5 }, () => ball(1, 5, { runs: 0 }))]);
    const calls = generateCalls(e, 1, 6, data);
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(calls.length).toBeLessThanOrEqual(3);
    const kinds = calls.map((c) => c.kind);
    expect(kinds).toContain('total');
    expect(kinds).toContain('batter'); // A is on 38
    expect(kinds).toContain('partnership'); // 38 together
    for (const c of calls) {
      expect(c.chance).toBeGreaterThan(0);
      expect(c.chance).toBeLessThan(1);
      const [yes, no] = optionsFor(c);
      expect(yes.points).toBeGreaterThan(0);
      expect(no.chance).toBeCloseTo(1 - yes.chance);
    }
  });
  it('always has two calls even when only a total fits', () => {
    const e = index([start(), ...overs(1, 0, 6, 5, { batter: 'A', nonStriker: 'B' })]);
    expect(generateCalls(e, 1, 6, data).length).toBeGreaterThanOrEqual(2);
  });
  it('settles a batter call: yes at 50, no on a dismissal', () => {
    const base = index([start(), ball(1, 0, { runs: 40, bat: 40 })]);
    const settle = { kind: 'batter', name: 'A', from: base.length };
    expect(decide(settle, base, 1)).toBeNull();
    const yes = index([...base, ball(1, 1, { runs: 6 })]);
    expect(decide(settle, yes, 1)).toBeNull();
    const yes2 = index([...yes, ball(1, 1, { runs: 4 })]);
    expect(decide(settle, yes2, 1)).toBe('yes');
    const no = index([...base, ball(1, 1, { wickets: [wk('A')] })]);
    expect(decide(settle, no, 1)).toBe('no');
    expect(decide(settle, index([...base, end(1)]), 1)).toBe('no');
  });
  it('settles a partnership call: yes at 50 together, no on a wicket', () => {
    const base = index([start(), ball(1, 0, { runs: 30 })]);
    const settle = { kind: 'partnership', wickets: 0, runs: 30, from: base.length };
    expect(decide(settle, base, 1)).toBeNull();
    expect(decide(settle, index([...base, ball(1, 1, { runs: 20 })]), 1)).toBe('yes');
    expect(decide(settle, index([...base, ball(1, 1, { runs: 10 }), ball(1, 1, { wickets: [wk('B')] })]), 1)).toBe('no');
  });
  it('settles a total call: yes when reached, no when the span ends short', () => {
    const base = index([start(), ...overs(1, 0, 6, 8)]);
    const settle = { kind: 'total', n: 60, endOver: 8, from: base.length };
    expect(decide(settle, base, 1)).toBeNull(); // 48 now
    const reach = index([...base, ball(1, 6, { runs: 6 }), ball(1, 6, { runs: 6 })]);
    expect(decide(settle, reach, 1)).toBe('yes');
    const short = index([...base, ...overs(1, 6, 3, 0)]);
    expect(decide(settle, short, 1)).toBe('no');
    const midway = index([...base, ...overs(1, 6, 2, 0), ball(1, 8, { runs: 0 })]);
    expect(decide(settle, midway, 1)).toBeNull();
  });
  it('opens a window at the end of over 6, locks calls when over 7 starts, and settles when decided', () => {
    const tiny = { ...data };
    const all = index([start(), ...overs(1, 0, 6, 7, { batter: 'A', nonStriker: 'B' }), ...overs(1, 6, 3, 6, { batter: 'A', nonStriker: 'B' })]);
    let state = createMilestoneState();
    const step = (n, extra = {}) => {
      state = milestoneReducer(state, { type: 'events', events: all.slice(0, n), data: tiny, now: 5, maxOvers: 20, blocked: false, opensBefore: (o) => windowKind(o) === 'milestone', ...extra });
    };
    const sixth = 1 + 36;
    step(sixth - 1);
    expect(state.window).toBeNull();
    step(sixth);
    expect(state.window).not.toBeNull();
    expect(state.window.calls.length).toBeGreaterThanOrEqual(2);
    const total = state.window.calls.find((c) => c.kind === 'total');
    state = milestoneReducer(state, { type: 'choose', call: total.id, choice: 'no' });
    state = milestoneReducer(state, { type: 'choose', call: total.id, choice: 'no' }); // tap again clears
    expect(state.window.choices).toEqual({});
    state = milestoneReducer(state, { type: 'choose', call: total.id, choice: 'yes' });
    step(sixth + 1); // first ball of over 7
    expect(state.window).toBeNull();
    expect(state.live).toHaveLength(1);
    step(all.length); // three more overs
    expect(state.live).toHaveLength(0);
    expect(state.history).toHaveLength(1);
    expect(state.history[0].rows[0].won).toBeDefined();
    expect(state.total).toBe(state.history[0].total);
  });
  it('opens nothing during a duel, and nothing for a late joiner', () => {
    const all = index([start(), ...overs(1, 0, 6, 7)]);
    const run = (extra) => milestoneReducer(createMilestoneState(), { type: 'events', events: all, data, now: 5, maxOvers: 20, blocked: false, opensBefore: () => true, ...extra });
    const blocked = run({ blocked: true });
    expect(blocked.window).toBeNull();
    expect(blocked.skipped).not.toBeNull();
    expect(run({ fresh: false }).window).toBeNull();
  });
  it('inningsState tracks the partnership across wickets', () => {
    const e = index([start(), ball(1, 0, { runs: 10 }), ball(1, 0, { runs: 1, wickets: [wk('A')] }), ball(1, 0, { runs: 4, batter: 'C', nonStriker: 'B' })]);
    const s = inningsState(e, 1);
    expect(s.wickets).toBe(1);
    expect(s.partnership).toBe(4);
    expect(s.runs).toBe(15);
  });
});

import { chooseStar, emptyPrematch, loadPrematch, prematchLeft, savePrematch } from './prematch.js';

describe('pre-match memory', () => {
  const memory = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  };
  it('remembers picks per place and ignores junk', () => {
    const s = memory();
    expect(loadPrematch('solo', s)).toEqual(emptyPrematch());
    savePrematch('ABC123', { toss: { winner: 'Mumbai Indians', decision: 'field' }, star: { captain: 'X', vice: 'Y' } }, s);
    expect(loadPrematch('ABC123', s).star).toEqual({ captain: 'X', vice: 'Y' });
    expect(loadPrematch('solo', s)).toEqual(emptyPrematch());
    s.setItem('cricngage.prematch', '{bad');
    expect(loadPrematch('ABC123', s)).toEqual(emptyPrematch());
  });
  it('captain and vice-captain are never the same player', () => {
    const star = chooseStar({ captain: 'A', vice: 'B' }, 'vice', 'A');
    expect(star).toEqual({ captain: null, vice: 'A' });
  });
  it('the room window is 2 minutes from creation', () => {
    expect(prematchLeft(1000, 1000)).toBe(120);
    expect(prematchLeft(1000, 61000)).toBe(60);
    expect(prematchLeft(1000, 200000)).toBe(0);
  });
});
