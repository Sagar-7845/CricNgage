import { describe, expect, it } from 'vitest';
import matchJson from '../data/ipl-1529276.json';
import captainModel from '../data/captain-model.json';
import overlay from '../data/simulated-reviews.json';
import { allReviews } from './drs.js';
import { isWicketKind, parseCricsheet } from './cricsheet.js';
import { MAX_MOMENTS, MIN_GAP_BALLS, MIN_MOMENTS, candidateMoments, catchUpSeconds, momentsSince, rankMoments, roomMoments, withScores } from './catchup.js';

const { info, events } = parseCricsheet(matchJson);
const reviews = allReviews(events, { overlay, simulated: true });
const cands = candidateMoments(events, info, { model: captainModel, reviews });

describe('candidate moments', () => {
  it('finds wickets, sixes, death-over fours, fifties, big overs and swings from the log', () => {
    const kinds = new Set(cands.map((m) => m.kind));
    for (const k of ['wicket', 'six', 'four', 'fifty', 'hundred', 'over', 'review']) expect(kinds.has(k)).toBe(true);
    expect(cands.filter((m) => m.kind === 'wicket')).toHaveLength(events.filter((e) => e.type === 'ball' && e.wickets.some((w) => isWicketKind(w.kind))).length);
    // fours count only in the death overs
    expect(cands.filter((m) => m.kind === 'four').every((m) => events[m.seq].over >= 15)).toBe(true);
    expect(cands.filter((m) => m.kind === 'over').every((m) => m.data.runs >= 15)).toBe(true);
  });
  it('flags a win-chance swing only above 10 points, in the second innings', () => {
    // this match drifts slowly under the real model, so use a softer, shifted one that moves more per over
    const w = captainModel.winProbability;
    const steep = { ...captainModel, winProbability: { ...w, coef: w.coef.map((c) => c * 0.3), intercept: w.intercept * 0.3 + 2 } };
    const swings = candidateMoments(events, info, { model: steep }).filter((x) => x.kind === 'swing');
    expect(swings.length).toBeGreaterThan(0);
    expect(cands.filter((x) => x.kind === 'swing')).toHaveLength(0); // the real model: no over moves it by more than 10 points here
    for (const m of swings) {
      expect(m.innings).toBe(2);
      expect(m.data.points).toBeGreaterThan(10);
    }
  });
  it('is the same on a log that stops early: only balls already shown count', () => {
    const early = candidateMoments(events.slice(0, 120), info, { model: captainModel });
    const same = cands.filter((m) => m.seq < 100 && m.kind !== 'over' && m.kind !== 'swing' && m.kind !== 'review');
    for (const m of same) expect(early.some((x) => x.id === m.id)).toBe(true);
  });
});

describe('ranking and the minimum gap', () => {
  const ranked = rankMoments(cands);
  it('returns 8 to 12 moments in match order', () => {
    expect(ranked.length).toBeGreaterThanOrEqual(MIN_MOMENTS);
    expect(ranked.length).toBeLessThanOrEqual(MAX_MOMENTS);
    expect(ranked.every((m, i) => i === 0 || ranked[i - 1].seq <= m.seq)).toBe(true);
  });
  it('keeps picked moments at least one over apart, so one over never dominates', () => {
    for (let i = 0; i < ranked.length; i++) for (let j = i + 1; j < ranked.length; j++) {
      if (ranked[i].innings === ranked[j].innings) expect(Math.abs(ranked[i].pos - ranked[j].pos)).toBeGreaterThanOrEqual(MIN_GAP_BALLS);
    }
  });
  it('prefers high impact: a hundred or fifty beats a lone four', () => {
    const fake = [
      { id: 'a', kind: 'four', seq: 1, pos: 1001, impact: 25, innings: 1 },
      { id: 'b', kind: 'six', seq: 2, pos: 1002, impact: 60, innings: 1 },
      { id: 'c', kind: 'wicket', seq: 40, pos: 1040, impact: 80, innings: 1 },
    ];
    expect(rankMoments(fake, { min: 1 }).map((m) => m.id)).toEqual(['b', 'c']); // a is within a over of b
  });
  it('relaxes the gap to reach the minimum when there is little to show', () => {
    const tight = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, kind: 'six', seq: i * 3, pos: 1000 + i * 3, impact: 30 + i, innings: 1 }));
    const r = rankMoments(tight);
    expect(r.length).toBeGreaterThanOrEqual(MIN_MOMENTS);
  });
  it('caps at 12 even with many candidates', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, kind: 'six', seq: i * 8, pos: 1000 + i * 8, impact: 30 + (i % 7), innings: 1 }));
    expect(rankMoments(many)).toHaveLength(MAX_MOMENTS);
  });
});

describe('moments since a ball', () => {
  it('only counts balls after the one given and up to the head', () => {
    const cut = events.slice(0, 200);
    const all = momentsSince(cut, info, -1, { model: captainModel });
    const later = momentsSince(cut, info, 120, { model: captainModel });
    expect(later.every((m) => m.seq > 120 && m.seq < 200)).toBe(true);
    expect(later.length).toBeLessThanOrEqual(all.length);
  });
  it('attaches the score at each ball and estimates the time', () => {
    const [m] = withScores(momentsSince(events.slice(0, 200), info, -1, { model: captainModel }), events, info);
    expect(m.score.runs).toBeGreaterThanOrEqual(0);
    expect(catchUpSeconds(10)).toBe(45);
    expect(catchUpSeconds(0)).toBe(1);
  });
});

describe('room moments', () => {
  const balls = events.filter((e) => e.type === 'ball');
  const entry = (id, playerId, feature, points, ball) => ({ id, playerId, feature, points, ball, reason: '', at: 0 });
  it('finds big correct calls, challenge wins and lead changes', () => {
    const entries = [
      entry('a', 'p1', 'call', 12, balls[10].label),
      entry('b', 'p2', 'call', 40, balls[40].label),
      entry('c', 'p1', 'challenge', 20, balls[60].label),
      entry('t', 'p1', 'toss', 20, ''),
    ];
    const r = roomMoments(entries, events, (id) => id);
    const subs = r.map((m) => m.data.sub);
    expect(subs).toContain('bigcall');
    expect(subs).toContain('challenge');
    expect(subs).toContain('lead'); // p2 passes p1 at ball 40
    expect(r.every((m) => m.kind === 'room')).toBe(true);
    expect(r.some((m) => m.data.name === 'p2')).toBe(true);
  });
  it('they rank with the rest', () => {
    const entries = [entry('x', 'p1', 'challenge', 20, balls[30].label)];
    const rm = roomMoments(entries, events, (id) => id);
    expect(rankMoments([...cands, ...rm]).length).toBeLessThanOrEqual(MAX_MOMENTS);
  });
});

import { AWAY_MS, listMoments, promptText, shouldCatchUp } from './catchup.js';
describe('when to offer a catch-up', () => {
  it('only after more than 2 minutes away', () => {
    expect(AWAY_MS).toBe(120000);
    expect(shouldCatchUp(119999)).toBe(false);
    expect(shouldCatchUp(120000)).toBe(false);
    expect(shouldCatchUp(120001)).toBe(true);
    expect(shouldCatchUp(NaN)).toBe(false);
  });
  it('words the prompt with the count and the time', () => {
    expect(promptText(9)).toBe('You missed 9 moments. Catch up in about 41 seconds?');
    expect(promptText(1)).toBe('You missed 1 moment. Catch up in about 5 seconds?');
  });
  it('lists every notable moment so far for the Moments page', () => {
    const list = listMoments(events.slice(0, 250), info, { model: captainModel });
    expect(list.length).toBeGreaterThan(MAX_MOMENTS);
    expect(list.every((m, i) => i === 0 || list[i - 1].seq <= m.seq)).toBe(true);
    expect(list[0].score).toBeTruthy();
  });
});
