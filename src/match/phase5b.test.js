import { describe, expect, it } from 'vitest';
import matchJson from '../data/ipl-1529276.json';
import reviewData from '../data/ipl-reviews.json';
import overlay from '../data/simulated-reviews.json';
import model from '../data/captain-model.json';
import { commitFor } from '../rooms/roomChallenge.js';
import { parseCricsheet } from './cricsheet.js';
import {
  allReviews, ballIsOut, basePoints, createDrsState, decay, drsPoints, drsReducer, heldReview, inningsTeams, outcomeShare, realReview, reviewAt, settleReview, simulatedReview, tallyReview, verdictView as drsVerdict,
} from './drs.js';
import {
  CAPTAIN_SECONDS, PARTICIPATION_POINTS, bowlingFigures, captainPoints, captainReducer, createCaptainState, eligibleBowlers, evaluateChoice, ineligibleReason, opensCaptain, realCaptainChoice, verdictView as captainVerdict, winProbability,
} from './captain.js';

const parsed = parseCricsheet(matchJson);
const events = parsed.events;

describe('simulated review overlay', () => {
  it('has four reviews, one of each kind, spread over powerplay, middle and death overs', () => {
    expect(overlay.reviews.map((r) => r.kind).sort()).toEqual(['a', 'b', 'c', 'd']);
    const phases = overlay.reviews.map((r) => {
      const over = Number(r.label.split('.')[0]) + 1;
      return over <= 6 ? 'powerplay' : over <= 15 ? 'middle' : 'death';
    });
    expect(new Set(phases)).toEqual(new Set(['powerplay', 'middle', 'death']));
  });

  it('sits on the real ball it names, and the ball is unchanged by it', () => {
    for (const r of overlay.reviews) {
      const e = events[r.seq];
      expect(e.type).toBe('ball');
      expect([e.innings, e.label, e.batter, e.bowler]).toEqual([r.innings, r.label, r.batter, r.bowler]);
    }
  });

  it('always agrees with the real outcome of the ball', () => {
    const teams = (i) => inningsTeams(events, i);
    for (const o of overlay.reviews) {
      const e = events[o.seq];
      const r = simulatedReview(events, o.seq, overlay);
      expect(r).not.toBeNull();
      // The final decision is what really happened on the ball.
      expect(r.final).toBe(ballIsOut(e) ? 'out' : 'not-out');
      expect(r.outcome).toBe(r.final === r.onField ? 'stands' : 'overturned');
      // A batting side reviews an out call; a bowling side a not-out call.
      expect(r.reviewedBy).toBe(r.onField === 'out' ? teams(o.innings).batting : teams(o.innings).bowling);
      if (o.kind === 'a') {
        expect([r.onField, r.final, r.outcome]).toEqual(['not-out', 'out', 'overturned']);
        expect(e.wickets[0].kind).toBe('caught');
        expect(e.wickets[0].fielders).toContain(o.keeper); // caught behind: the keeper took it
      }
      if (o.kind === 'b') expect([r.onField, r.final, r.outcome]).toEqual(['out', 'out', 'stands']);
      if (o.kind === 'c') {
        expect([r.onField, r.final, r.outcome]).toEqual(['out', 'not-out', 'overturned']);
        expect(e.runs.total).toBe(0);
        expect(e.legal).toBe(true);
      }
      if (o.kind === 'd') {
        expect([r.onField, r.final, r.outcome]).toEqual(['not-out', 'not-out', 'stands']);
        expect(e.runs.total).toBe(0);
      }
    }
  });

  it('is only used when switched on, and never adds events to the log', () => {
    const before = JSON.stringify(events);
    expect(allReviews(events, { overlay, simulated: false })).toHaveLength(0); // this match has no real reviews
    expect(allReviews(events, { overlay, simulated: true })).toHaveLength(4);
    expect(JSON.stringify(events)).toBe(before);
    expect(Object.isFrozen(events[overlay.reviews[0].seq])).toBe(true);
  });

  it('ignores an overlay entry that does not match the log', () => {
    const wrong = { reviews: [{ ...overlay.reviews[0], batter: 'Someone Else' }] };
    expect(simulatedReview(events, overlay.reviews[0].seq, wrong)).toBeNull();
  });

  it('lets a real review in the feed win over the overlay', () => {
    const real = events.map((e, i) => (i === overlay.reviews[0].seq ? { ...e, review: { by: 'Mumbai Indians', decision: 'upheld', umpiresCall: false } } : e));
    const r = reviewAt(real, overlay.reviews[0].seq, { overlay, simulated: true });
    expect(r.simulated).toBe(false);
    expect([r.onField, r.outcome, r.final]).toEqual(['not-out', 'overturned', 'out']);
  });
});

describe('real reviews from the feed', () => {
  it('reads who reviewed and what was decided', () => {
    const ev = events.map((e, i) => (i === 21 ? { ...e, review: { by: 'Chennai Super Kings', decision: 'struck down', umpiresCall: true } } : e));
    const r = realReview(ev, 21);
    expect(r).toMatchObject({ onField: 'out', outcome: 'stands', final: 'out', reviewedBy: 'Chennai Super Kings', simulated: false });
  });
});

describe('pricing and time decay', () => {
  it('prices a call at 10 divided by the share of that outcome in the archive', () => {
    expect(reviewData.reviews).toBe(reviewData.stands + reviewData.overturned);
    expect(outcomeShare(reviewData, 'overturned')).toBeCloseTo(reviewData.overturned / reviewData.reviews, 6);
    expect(basePoints(reviewData, 'overturned')).toBeCloseTo(10 / outcomeShare(reviewData, 'overturned'), 6);
    expect(basePoints(reviewData, 'overturned')).toBeGreaterThan(basePoints(reviewData, 'stands')); // rarer pays more
  });

  it('gives full points in the first 5 seconds, then falls linearly to 50% at the lock', () => {
    expect(decay(0)).toBe(1);
    expect(decay(5000)).toBe(1);
    expect(decay(12500)).toBeCloseTo(0.75, 6);
    expect(decay(20000)).toBe(0.5);
    expect(decay(25000)).toBe(0.5);
    const full = drsPoints(reviewData, 'overturned', 2000);
    expect(full).toBe(Math.round(basePoints(reviewData, 'overturned')));
    expect(drsPoints(reviewData, 'overturned', 20000)).toBe(Math.round(basePoints(reviewData, 'overturned') / 2));
    expect(drsPoints(reviewData, 'overturned', 10000)).toBeLessThan(full);
    expect(drsPoints(reviewData, 'overturned', 10000)).toBeGreaterThan(drsPoints(reviewData, 'overturned', 20000));
  });
});

describe('DRS settlement', () => {
  const review = simulatedReview(events, overlay.reviews[0].seq, overlay); // c: overturned
  it('pays a right call with the decay and nothing for a wrong or missing call', () => {
    expect(settleReview(review, 'overturned', 1000, reviewData)).toMatchObject({ correct: true, points: drsPoints(reviewData, 'overturned', 1000) });
    expect(settleReview(review, 'stands', 1000, reviewData)).toMatchObject({ correct: false, points: 0 });
    expect(settleReview(review, null, 0, reviewData)).toMatchObject({ choice: null, points: 0 });
  });

  it('counts only reveals that match their hash', () => {
    const salt = 'abc';
    const node = {
      calls: { a: { hash: commitFor('overturned', salt) }, b: { hash: commitFor('stands', salt) }, c: { hash: commitFor('stands', salt) } },
      reveals: { a: { choice: 'overturned', salt }, b: { choice: 'stands', salt }, c: { choice: 'overturned', salt } /* cheat */ },
    };
    expect(tallyReview(node, 'overturned', commitFor)).toEqual({ right: 1, total: 2 });
    expect(tallyReview(undefined, 'stands', commitFor)).toEqual({ right: 0, total: 0 });
  });

  const run = (choice, at) => {
    let s = createDrsState();
    s = drsReducer(s, { type: 'events', events: events.slice(0, review.seq + 1), now: 1000, blocked: false, find: (ev, i) => reviewAt(ev, i, { overlay, simulated: true }) });
    expect(s.current.phase).toBe('open');
    expect(heldReview(events.slice(0, review.seq + 1), (ev, i) => reviewAt(ev, i, { overlay, simulated: true }), s)).not.toBeNull();
    if (choice) s = drsReducer(s, { type: 'choose', choice, at });
    s = drsReducer(s, { type: 'lock' });
    s = drsReducer(s, { type: 'reveal', data: reviewData });
    return s;
  };

  it('opens on the review ball, holds it back, then settles and releases it', () => {
    const s = run('overturned', 1000 + 3000);
    expect(s.current.phase).toBe('reveal');
    expect(heldReview(events.slice(0, review.seq + 1), (ev, i) => reviewAt(ev, i, { overlay, simulated: true }), s)).toBeNull();
    expect(s.history[0]).toMatchObject({ correct: true, points: drsPoints(reviewData, 'overturned', 3000) });
    expect(s.total).toBe(s.history[0].points);
    const done = drsReducer(s, { type: 'finish' });
    expect(done.current).toBeNull();
  });

  it('uses the time of the last change for the decay and lets a call be taken back', () => {
    let s = createDrsState();
    s = drsReducer(s, { type: 'events', events: events.slice(0, review.seq + 1), now: 0, blocked: false, find: (ev, i) => reviewAt(ev, i, { overlay, simulated: true }) });
    s = drsReducer(s, { type: 'choose', choice: 'overturned', at: 1000 });
    s = drsReducer(s, { type: 'choose', choice: 'overturned', at: 2000 }); // tap again: cleared
    expect(s.current.choice).toBeNull();
    s = drsReducer(s, { type: 'choose', choice: 'overturned', at: 15000 });
    s = drsReducer(s, { type: 'expire' });
    s = drsReducer(s, { type: 'choose', choice: 'stands', at: 16000 }); // too late: ignored
    s = drsReducer(s, { type: 'reveal', data: reviewData });
    expect(s.history[0].points).toBe(drsPoints(reviewData, 'overturned', 15000));
  });

  it('no call, no verdict entry; a verdict shows the decision and the crowd', () => {
    const s = run(null, 0);
    expect(s.history).toHaveLength(0);
    expect(s.total).toBe(0);
    const v = drsVerdict(run('overturned', 1500).history[0], { right: 3, total: 4 });
    expect(v.subtitle).toBe('NOT OUT: RD Gaikwad');
    expect(v.rows[0]).toMatchObject({ won: true, crowd: { right: 3, total: 4 } });
    expect(v.rows[0].label).toContain('simulated review');
  });

  it('does not open during a duel, and does not offer a review in skipped overs', () => {
    let s = drsReducer(createDrsState(), { type: 'events', events: events.slice(0, review.seq + 1), now: 0, blocked: true, find: (ev, i) => reviewAt(ev, i, { overlay, simulated: true }) });
    expect(s.current).toBeNull();
    expect(s.skipped).not.toBeNull();
    s = drsReducer(createDrsState(), { type: 'reset', processed: 200 });
    s = drsReducer(s, { type: 'events', events: events.slice(0, 201), now: 0, blocked: false, find: (ev, i) => reviewAt(ev, i, { overlay, simulated: true }) });
    expect(s.current).toBeNull(); // the first three reviews were skipped
  });
});

// ----- Captain's Call -----

const second = 2;
const squadOf = (team) => parsed.info.players[team];
const bowlingSide = inningsTeams(events, 1).bowling; // Mumbai Indians bowl the first innings

describe("Captain's Call bowler eligibility", () => {
  const at = (innings, completed) => {
    const idx = events.findIndex((e) => e.type === 'ball' && e.innings === innings && e.over === completed);
    return events.slice(0, idx);
  };
  const options = (innings, completed) =>
    eligibleBowlers({ events: at(innings, completed), innings, squad: squadOf(inningsTeams(events, innings).bowling), model, completed });

  it('never lists the bowler of the previous over', () => {
    for (const completed of [15, 16, 17, 18, 19]) {
      const upTo = at(1, completed);
      const prev = upTo.filter((e) => e.type === 'ball' && e.over === completed - 1).at(-1).bowler;
      expect(options(1, completed).map((o) => o.name)).not.toContain(prev);
      expect(ineligibleReason({ events: upTo, innings: 1, name: prev, completed })).toBe('bowled the previous over');
    }
  });

  it('never lists a bowler who has bowled 4 overs', () => {
    for (const completed of [15, 16, 17, 18, 19]) {
      const figs = bowlingFigures(at(1, completed), 1);
      const maxed = [...figs.values()].filter((f) => f.overs.size >= 4).map((f) => f.name);
      for (const o of options(1, completed)) {
        expect(maxed).not.toContain(o.name);
        expect(o.oversLeft).toBeGreaterThan(0);
        expect(o.oversLeft).toBeLessThanOrEqual(4);
      }
    }
  });

  it('shows overs left and figures so far', () => {
    const list = options(1, 15);
    expect(list.length).toBeGreaterThan(0);
    for (const o of list) {
      const f = bowlingFigures(at(1, 15), 1).get(o.name);
      expect(o.oversLeft).toBe(4 - (f ? f.overs.size : 0));
      expect(o.figures.runs).toBe(f?.runs ?? 0);
    }
  });

  it('limits a hand-made case exactly: 4 overs used and last over excluded', () => {
    const mk = (over, bowler) => Array.from({ length: 6 }, (_, k) => ({ type: 'ball', seq: 0, innings: 1, over, legal: true, label: `${over}.${k + 1}`, bowler, batter: 'X', runs: { batter: 1, extras: 0, total: 1 }, extras: {}, wickets: [] }));
    const log = [[0, 'A'], [1, 'B'], [2, 'A'], [3, 'B'], [4, 'A'], [5, 'B'], [6, 'A'], [7, 'B'], [8, 'C'], [9, 'D'], [10, 'C'], [11, 'D'], [12, 'C'], [13, 'D'], [14, 'E']].flatMap(([o, b]) => mk(o, b));
    const res = eligibleBowlers({ events: log, innings: 1, squad: ['A', 'B', 'C', 'D', 'E', 'F'], model: { bowlers: {} }, completed: 15 });
    // A and B have bowled 4 each; D has 3 but nothing blocks D; E bowled the last over; C has 3; F has not bowled and the model does not know F.
    expect(res.map((r) => r.name).sort()).toEqual(['C', 'D']);
    expect(res.find((r) => r.name === 'C').oversLeft).toBe(1);
    expect(res.find((r) => r.name === 'D').oversLeft).toBe(1);
  });

  it('opens only for fans of the bowling team, in overs 16 to 20', () => {
    expect(opensCaptain(16, 1, bowlingSide, events)).toBe(true);
    expect(opensCaptain(20, 1, bowlingSide, events)).toBe(true);
    expect(opensCaptain(15, 1, bowlingSide, events)).toBe(false);
    expect(opensCaptain(16, 1, inningsTeams(events, 1).batting, events)).toBe(false);
    expect(opensCaptain(16, second, inningsTeams(events, 1).batting, events)).toBe(true); // they bowl the second innings
    expect(opensCaptain(16, 1, null, events)).toBe(false);
  });
});

describe("Captain's Call scoring", () => {
  const m = { league: { deathRunsPerOver: 10 }, bowlers: { Cheap: { exp: 8 }, Costly: { exp: 12 }, Mid: { exp: 10 } }, winProbability: model.winProbability };

  it('first innings: 5 points per 0.5 runs saved, at least 2 for taking part', () => {
    const none = null;
    const real = evaluateChoice(m, 'Costly', none);
    expect(captainPoints(evaluateChoice(m, 'Cheap', none), real).points).toBe(40); // 4 runs saved = 8 halves = 40
    expect(captainPoints(evaluateChoice(m, 'Mid', none), real)).toMatchObject({ points: 20, beat: true });
    expect(captainPoints(evaluateChoice(m, 'Costly', none), real).points).toBe(PARTICIPATION_POINTS);
    expect(captainPoints(real, evaluateChoice(m, 'Cheap', none))).toMatchObject({ points: PARTICIPATION_POINTS, beat: false });
    expect(evaluateChoice(m, 'Nobody', none).expRuns).toBe(10); // unknown bowler: league average
  });

  it('second innings: 5 points per percentage point of win probability', () => {
    const state = { needed: 40, ballsLeft: 30, wicketsInHand: 5 };
    const a = evaluateChoice(m, 'Cheap', state);
    const b = evaluateChoice(m, 'Costly', state);
    expect(a.chaseWin).toBeLessThan(b.chaseWin);
    const r = captainPoints(a, b);
    expect(r.unit).toBe('win probability points');
    expect(r.points).toBe(Math.max(PARTICIPATION_POINTS, Math.round(5 * (b.chaseWin - a.chaseWin) * 100)));
    expect(captainPoints(b, a)).toMatchObject({ points: PARTICIPATION_POINTS, beat: false });
  });

  it('judges the decision, not the luck: the points ignore what the over actually produced', () => {
    const state = { needed: 40, ballsLeft: 30, wicketsInHand: 5 };
    const user = evaluateChoice(m, 'Cheap', state);
    const real = evaluateChoice(m, 'Costly', state);
    const lucky = captainPoints(user, real);
    // Same choices, a different real over: nothing in the scoring reads it.
    expect(captainPoints(user, real)).toEqual(lucky);
    expect(captainPoints.length).toBe(2);
  });

  it('the win probability model behaves: more runs needed or fewer wickets is worse for the chasers', () => {
    const base = { needed: 60, ballsLeft: 36, wicketsInHand: 6 };
    expect(winProbability(model, { ...base, needed: 40 })).toBeGreaterThan(winProbability(model, base));
    expect(winProbability(model, { ...base, wicketsInHand: 3 })).toBeLessThan(winProbability(model, base));
    expect(winProbability(model, { ...base, ballsLeft: 60 })).toBeGreaterThan(winProbability(model, base));
    expect(winProbability(model, { ...base, needed: 0 })).toBe(1);
    expect(winProbability(model, { ...base, ballsLeft: 0 })).toBe(0);
  });
});

describe("Captain's Call window", () => {
  const info = parsed.info;
  const fan = bowlingSide;
  const input = (upTo) => ({ events: upTo, info, model, now: 0, blocked: false, squadOf, opensBefore: (n, innings) => opensCaptain(n, innings, fan, events) });
  const endOf = (innings, over) => {
    let legal = 0;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.type === 'ball' && e.innings === innings && e.over === over && e.legal && ++legal === 6) return i + 1;
    }
    return events.length;
  };

  it('opens at the end of over 15 for the bowling side, with the 30 second window and a state', () => {
    const s = captainReducer(createCaptainState(), { type: 'events', ...input(events.slice(0, endOf(1, 14))) });
    expect(s.window).toMatchObject({ id: 'c-1-15', seconds: CAPTAIN_SECONDS, innings: 1, completed: 15 });
    expect(s.window.state).toBeNull(); // first innings
    expect(s.window.options.length).toBeGreaterThan(1);
  });

  it('does not open for the batting side, nor before over 16', () => {
    const batting = (n, innings) => opensCaptain(n, innings, inningsTeams(events, 1).batting, events);
    const s = captainReducer(createCaptainState(), { type: 'events', ...input(events.slice(0, endOf(1, 14))), opensBefore: batting });
    expect(s.window).toBeNull();
    const early = captainReducer(createCaptainState(), { type: 'events', ...input(events.slice(0, endOf(1, 13))) });
    expect(early.window).toBeNull();
  });

  it('locks a choice, then settles it once the real over is bowled', () => {
    let s = captainReducer(createCaptainState(), { type: 'events', ...input(events.slice(0, endOf(1, 14))) });
    const pick = s.window.options[0].name;
    s = captainReducer(s, { type: 'choose', name: pick });
    s = captainReducer(s, { type: 'choose', name: 'Not A Bowler' }); // ignored
    expect(s.window.choice).toBe(pick);
    s = captainReducer(s, { type: 'lock' });
    expect(s.live).toHaveLength(1);
    s = captainReducer(s, { type: 'events', ...input(events.slice(0, endOf(1, 15))) });
    expect(s.live).toHaveLength(0);
    const h = s.history[0];
    expect(h.realName).toBe(realCaptainChoice(events, 1, 15));
    expect(h.points).toBeGreaterThanOrEqual(PARTICIPATION_POINTS);
    expect(s.total).toBe(h.points);
    const v = captainVerdict(h);
    expect(v.notes).toContain('Model trained on past IPL matches');
    expect(v.rows[0].detail).toHaveLength(3);
  });

  it('no choice, no points', () => {
    let s = captainReducer(createCaptainState(), { type: 'events', ...input(events.slice(0, endOf(1, 14))) });
    s = captainReducer(s, { type: 'expire' });
    s = captainReducer(s, { type: 'events', ...input(events.slice(0, endOf(1, 15))) });
    expect(s.history).toHaveLength(0);
    expect(s.total).toBe(0);
  });

  it('second innings: uses the chase state and the win probability', () => {
    const inn2 = { ...input(events.slice(0, endOf(2, 14))), opensBefore: (n, innings) => opensCaptain(n, innings, inningsTeams(events, 2).bowling, events) };
    const s = captainReducer(createCaptainState(), { type: 'events', ...inn2 });
    expect(s.window?.state).toMatchObject({ ballsLeft: 30 });
    expect(s.window.state.needed).toBeGreaterThan(0);
  });
});

describe('heartbeat and fan reviews', () => {
  it('beats faster as the lock approaches', async () => {
    const { beatPeriod, SLOW_BEAT_MS, FAST_BEAT_MS } = await import('./drs.js');
    expect(beatPeriod(0)).toBe(SLOW_BEAT_MS);
    expect(beatPeriod(20000)).toBe(FAST_BEAT_MS);
    expect(beatPeriod(10000)).toBeLessThan(beatPeriod(5000));
    expect(beatPeriod(99999)).toBe(FAST_BEAT_MS);
  });

  it('a fan review the feed never decides is voided: no points either way', () => {
    const fan = { id: 'f-1-100', fan: true, seq: 100, innings: 1, label: '8.2', batter: 'A', bowler: 'B', onField: null, reviewedBy: null, outcome: null, simulated: false };
    let s = drsReducer(createDrsState(), { type: 'start', review: fan, now: 0 });
    expect(heldReview(events.slice(0, 101), () => null, s)).toBeNull(); // the ball is already on the scoreboard
    s = drsReducer(s, { type: 'choose', choice: 'stands', at: 1000 });
    s = drsReducer(s, { type: 'lock' });
    s = drsReducer(s, { type: 'reveal', data: reviewData });
    expect(s.current.entry.void).toBe(true);
    expect(s.history).toHaveLength(0);
    expect(s.total).toBe(0);
    expect(drsReducer(s, { type: 'start', review: fan, now: 0 })).toBe(s); // one review at a time
  });

  it('retimes the window to the server start', () => {
    const r = simulatedReview(events, overlay.reviews[0].seq, overlay);
    let s = drsReducer(createDrsState(), { type: 'start', review: r, now: 1000 });
    s = drsReducer(s, { type: 'retime', openedAt: 1300 });
    expect(s.current.openedAt).toBe(1300);
  });
});
