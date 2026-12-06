import { describe, expect, it } from 'vitest';
import hist from '../data/ipl-overs.json';
import {
  AI_ACCEPT_MAX_SHARE,
  addPoints,
  aiResponse,
  challengeReducer,
  claimCard,
  claimMet,
  claimPoints,
  claimShare,
  createChallenge,
  isValidClaim,
  kindFor,
  settleClaim,
} from './challenge.js';
import { loadPoints, loadTeam, savePoints, saveTeam, teamCode, teamSlug } from './preferences.js';

/** A tiny histogram to check the arithmetic by hand: 100 overs of 6 balls, runs 0..4 in 10/20/40/20/10 overs. */
const tiny = { overs: 100, byBalls: { 6: [10, 20, 40, 20, 10], 1: [50, 50] } };
const seeded = (...vals) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

describe('shares and points', () => {
  it('counts overs that reached N (target) or stayed below N (limit)', () => {
    // 20 + 10 = 30 overs reached 3; smoothed (30 + 0.5) / 101
    expect(claimShare(tiny, 'target', 3, 6)).toBeCloseTo(30.5 / 101);
    expect(claimShare(tiny, 'limit', 3, 6)).toBeCloseTo(70.5 / 101); // 10 + 20 + 40 below 3 -> 70
    expect(claimShare(tiny, 'target', 1, 1)).toBeCloseTo(50.5 / 101);
  });

  it('keeps a share strictly between 0 and 1, even for impossible claims', () => {
    const s = claimShare(tiny, 'target', 30, 6);
    expect(s).toBeGreaterThan(0);
    expect(claimShare(tiny, 'limit', 30, 6)).toBeLessThan(1);
    expect(Number.isFinite(claimPoints(s))).toBe(true);
  });

  it('awards 10 divided by the share', () => {
    expect(claimPoints(0.5)).toBe(20);
    expect(claimPoints(0.25)).toBe(40);
    expect(claimPoints(1)).toBe(10);
    expect(claimCard(tiny, 'target', 3, 6).points).toBe(Math.round(10 / (30.5 / 101)));
  });

  it('pays more for rarer claims on the real dataset', () => {
    const pts = (n) => claimCard(hist, 'target', n, 6).points;
    expect(pts(5)).toBeLessThan(pts(10));
    expect(pts(10)).toBeLessThan(pts(16));
    expect(pts(16)).toBeLessThan(pts(24));
    const limit = (n) => claimCard(hist, 'limit', n, 6).points;
    expect(limit(5)).toBeGreaterThan(limit(12)); // holding them under 5 is rarer than under 12
  });

  it('uses the right distribution for a shorter stretch of the over', () => {
    expect(claimShare(hist, 'target', 10, 3)).toBeLessThan(claimShare(hist, 'target', 10, 6));
  });

  it('has a believable dataset', () => {
    expect(hist.overs).toBeGreaterThan(40000);
    // Average over is about 8 runs, so reaching 8 should be roughly a coin flip.
    expect(claimShare(hist, 'target', 8, 6)).toBeGreaterThan(0.4);
    expect(claimShare(hist, 'target', 8, 6)).toBeLessThan(0.65);
  });
});

describe('claim settlement', () => {
  it('a target claim is met by N or more runs', () => {
    expect(claimMet('target', 8, 8)).toBe(true);
    expect(claimMet('target', 8, 7)).toBe(false);
  });

  it('a limit claim is met by fewer than N runs', () => {
    expect(claimMet('limit', 8, 7)).toBe(true);
    expect(claimMet('limit', 8, 8)).toBe(false);
  });

  it('gives the winner the claim points', () => {
    const won = settleClaim({ hist: tiny, kind: 'target', n: 3, balls: 6, runs: 4 });
    expect(won).toMatchObject({ met: true, winner: 'you', points: claimPoints(30.5 / 101) });
    const lost = settleClaim({ hist: tiny, kind: 'target', n: 3, balls: 6, runs: 2 });
    expect(lost).toMatchObject({ met: false, winner: 'opponent', points: claimPoints(30.5 / 101) });
  });

  it('settles a limit claim for the bowler', () => {
    const held = settleClaim({ hist: tiny, kind: 'limit', n: 3, balls: 6, runs: 2 });
    expect(held).toMatchObject({ met: true, winner: 'you', points: claimPoints(70.5 / 101) });
    const broken = settleClaim({ hist: tiny, kind: 'limit', n: 3, balls: 6, runs: 3 });
    expect(broken.winner).toBe('opponent');
  });

  it('does not depend on the real over', () => {
    const args = { hist: tiny, kind: 'target', n: 3, balls: 6, runs: 5 };
    expect(settleClaim(args)).toEqual(settleClaim({ ...args, real: { runs: 99 } }));
  });

  it('adds points to a tally without mutating it', () => {
    const t = { you: 10, opponent: 5 };
    expect(addPoints(t, 'you', 31)).toEqual({ you: 41, opponent: 5 });
    expect(t).toEqual({ you: 10, opponent: 5 });
  });
});

describe('negotiation', () => {
  const run = (state, ...actions) => actions.reduce(challengeReducer, state);
  const fresh = () => createChallenge({ role: 'batter', balls: 6 });

  it('derives the claim kind from the opener\'s role', () => {
    expect(kindFor('batter')).toBe('target');
    expect(kindFor('bowler')).toBe('limit');
    expect(createChallenge({ role: 'bowler', balls: 4 }).kind).toBe('limit');
  });

  it('bounds the claim by 6 per ball', () => {
    expect(isValidClaim(24, 4)).toBe(true);
    expect(isValidClaim(25, 4)).toBe(false);
    expect(isValidClaim(0, 4)).toBe(false);
    expect(run(fresh(), { type: 'draft', n: 99 }).n).toBe(fresh().n);
  });

  it('is accepted straight away', () => {
    const s = run(fresh(), { type: 'draft', n: 12 }, { type: 'propose' }, { type: 'accept' });
    expect(s).toMatchObject({ stage: 'accepted', final: 12 });
  });

  it('allows one counter, which the opener accepts', () => {
    const s = run(fresh(), { type: 'draft', n: 10 }, { type: 'propose' }, { type: 'counter', n: 14 });
    expect(s).toMatchObject({ stage: 'countered', n: 10, counter: 14 });
    expect(run(s, { type: 'accept' })).toMatchObject({ stage: 'accepted', final: 14 });
  });

  it('lets the opener decline the counter, ending the challenge', () => {
    const s = run(fresh(), { type: 'propose' }, { type: 'counter', n: 14 }, { type: 'decline' });
    expect(s).toMatchObject({ stage: 'declined', final: null });
  });

  it('allows only ONE counter and no counter to the counter', () => {
    const countered = run(fresh(), { type: 'propose' }, { type: 'counter', n: 14 });
    expect(run(countered, { type: 'counter', n: 16 })).toBe(countered);
    expect(run(fresh(), { type: 'counter', n: 14 }).stage).toBe('drafting'); // nothing proposed yet
  });

  it('ignores a counter equal to the offer or out of range', () => {
    const proposed = run(fresh(), { type: 'draft', n: 10 }, { type: 'propose' });
    expect(run(proposed, { type: 'counter', n: 10 })).toBe(proposed);
    expect(run(proposed, { type: 'counter', n: 99 })).toBe(proposed);
  });
});

describe('AI responder', () => {
  it('accepts a claim the claimant is unlikely to meet', () => {
    expect(aiResponse({ hist, kind: 'target', n: 16, balls: 6 })).toEqual({ action: 'accept' });
    expect(aiResponse({ hist, kind: 'limit', n: 3, balls: 6 })).toEqual({ action: 'accept' });
  });

  it('accepts a roughly even claim', () => {
    expect(claimShare(hist, 'target', 8, 6)).toBeLessThanOrEqual(AI_ACCEPT_MAX_SHARE);
    expect(aiResponse({ hist, kind: 'target', n: 8, balls: 6 })).toEqual({ action: 'accept' });
  });

  it('counters an easy target with a harder one near a fair share', () => {
    const r = aiResponse({ hist, kind: 'target', n: 3, balls: 6, rng: seeded(0.5) });
    expect(r.action).toBe('counter');
    expect(r.n).toBeGreaterThan(3);
    const share = claimShare(hist, 'target', r.n, 6);
    expect(share).toBeLessThanOrEqual(0.46);
    expect(share).toBeGreaterThan(0.25); // the first step down to a fair share, not a wild jump
  });

  it('counters a generous limit with a lower one', () => {
    const r = aiResponse({ hist, kind: 'limit', n: 20, balls: 6, rng: seeded(0.5) });
    expect(r.action).toBe('counter');
    expect(r.n).toBeLessThan(20);
    expect(claimShare(hist, 'limit', r.n, 6)).toBeLessThanOrEqual(0.46);
  });

  it('accepts when no harder claim exists', () => {
    // Every ball in this made-up dataset is a six, so a target of 6 off one ball is "easy",
    // but 6 is the most it can be: there is nothing harder to counter with.
    const allSixes = { overs: 10, byBalls: { 1: [0, 0, 0, 0, 0, 0, 10] } };
    expect(claimShare(allSixes, 'target', 6, 1)).toBeGreaterThan(AI_ACCEPT_MAX_SHARE);
    expect(aiResponse({ hist: allSixes, kind: 'target', n: 6, balls: 1 })).toEqual({ action: 'accept' });
    // And an easy target of 1 off one ball can be countered with a harder one.
    expect(aiResponse({ hist, kind: 'target', n: 1, balls: 1, rng: seeded(0.5) })).toMatchObject({ action: 'counter' });
  });

  it('shows the same points before and after a counter, from the same probabilities', () => {
    const offer = claimCard(hist, 'target', 3, 6);
    const r = aiResponse({ hist, kind: 'target', n: 3, balls: 6, rng: seeded(0.5) });
    expect(claimCard(hist, 'target', r.n, 6).points).toBeGreaterThan(offer.points);
  });
});

describe('preferences', () => {
  const store = () => {
    const d = {};
    return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, removeItem: (k) => { delete d[k]; } };
  };
  const teams = ['Chennai Super Kings', 'Mumbai Indians'];

  it('remembers the supported team, but only if it is in this match', () => {
    const s = store();
    expect(loadTeam(teams, s)).toBeNull();
    saveTeam('Mumbai Indians', s);
    expect(loadTeam(teams, s)).toBe('Mumbai Indians');
    expect(loadTeam(['Delhi Capitals', 'Punjab Kings'], s)).toBeNull();
    saveTeam(null, s);
    expect(loadTeam(teams, s)).toBeNull();
  });

  it('round-trips challenge points and survives bad data', () => {
    const s = store();
    savePoints({ you: 31, opponent: 12 }, s);
    expect(loadPoints(s)).toEqual({ you: 31, opponent: 12 });
    s.setItem('cricngage.challenge-points', 'nonsense');
    expect(loadPoints(s)).toEqual({ you: 0, opponent: 0 });
  });

  it('codes and accent slugs for teams', () => {
    expect(teamCode('Chennai Super Kings')).toBe('CSK');
    expect(teamSlug('Mumbai Indians')).toBe('mi');
    expect(teamCode('Royal Challengers Bengaluru')).toBe('RCB');
    expect(teamSlug('Royal Challengers Bengaluru')).toBe('default');
  });
});
