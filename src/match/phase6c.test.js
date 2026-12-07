import { describe, expect, it } from 'vitest';
import matchJson from '../data/ipl-1529276.json';
import { parseCricsheet } from './cricsheet.js';
import captainModel from '../data/captain-model.json';
import { bannerForBall } from './banners.js';
import { momentum, swung } from './momentum.js';
import { BANNER_MAX_WAIT_MS, freshBanners, isHidden, pickOverlay } from '../overlays/manager.js';

const { info, events } = parseCricsheet(matchJson);

describe('overlay manager', () => {
  it('shows one overlay by priority: DRS, death, call sheets, catch-up, banners, verdicts, coach marks', () => {
    expect(pickOverlay({ coach: true, verdict: true, call: true, death: true, drs: true })).toBe('drs');
    expect(pickOverlay({ coach: true, verdict: true, call: true, death: true })).toBe('death');
    expect(pickOverlay({ coach: true, verdict: true, call: true })).toBe('call');
    expect(pickOverlay({ coach: true, verdict: true, banner: true, story: true })).toBe('story');
    expect(pickOverlay({ coach: true, verdict: true, banner: true })).toBe('banner');
    expect(pickOverlay({ coach: true, verdict: true })).toBe('verdict');
    expect(pickOverlay({ coach: true })).toBe('coach');
    expect(pickOverlay({})).toBeNull();
  });
  it('a coach mark waits until every other overlay has closed', () => {
    const shown = pickOverlay({ call: true, coach: true });
    expect(isHidden(shown, 'coach')).toBe(true);
    expect(isHidden(pickOverlay({ coach: true }), 'coach')).toBe(false);
  });
  it('drops banners that waited too long', () => {
    const q = [{ id: 1, at: 0 }, { id: 2, at: 2000 }];
    expect(freshBanners(q, BANNER_MAX_WAIT_MS + 100).map((b) => b.id)).toEqual([2]);
  });
});

describe('broadcast banners', () => {
  const find = (pred) => events.findIndex(pred);
  it('names a six, a four and a wicket from the newest ball', () => {
    const six = find((e) => e.type === 'ball' && e.runs.batter === 6);
    expect(bannerForBall(six, events.slice(0, six + 1))).toMatchObject({ kind: 'six', text: 'SIX!' });
    const four = find((e) => e.type === 'ball' && e.runs.batter === 4);
    expect(bannerForBall(four, events.slice(0, four + 1)).kind).toBe('four');
    const wk = find((e) => e.type === 'ball' && e.wickets.length);
    const b = bannerForBall(wk, events.slice(0, wk + 1));
    expect(b.kind).toBe('wicket');
    expect(b.trail.length).toBeGreaterThan(0);
  });
  it('a jump of several balls shows nothing', () => {
    expect(bannerForBall(3, events.slice(0, 20))).toBeNull();
    expect(bannerForBall(20, events.slice(0, 20))).toBeNull();
  });
  it('announces a fifty on the ball that reaches it, once', () => {
    const hits = [];
    for (let i = 1; i < events.length; i++) {
      const b = bannerForBall(i, events.slice(0, i + 1));
      if (b && (b.kind === 'fifty' || b.kind === 'hundred')) hits.push(b);
    }
    for (const h of hits) expect(h.text).toMatch(/^(FIFTY|HUNDRED): /);
    expect(new Set(hits.map((h) => `${h.kind}-${h.player}-${h.key}`)).size).toBe(hits.length);
  });
});

describe('momentum ribbon', () => {
  const afterFirst = events.findIndex((e) => e.type === 'innings-end') + 1;
  it('has nothing in the first innings', () => {
    expect(momentum(events.slice(0, 60), info, captainModel)).toBeNull();
  });
  it('gives the chasing side a win chance in the second innings', () => {
    const m = momentum(events.slice(0, afterFirst + 40), info, captainModel);
    expect(m.p).toBeGreaterThan(0);
    expect(m.p).toBeLessThan(1);
    expect(m.series.length).toBeGreaterThan(5);
    expect(m.chasing).not.toBe(m.defending);
  });
  it('ends at 0 when the chase fails, and flags a swing over 10 points in an over', () => {
    const end = momentum(events, info, captainModel);
    expect(end.p).toBe(0);
    expect(swung({ swing: 0.12 })).toBe(true);
    expect(swung({ swing: -0.12 })).toBe(true);
    expect(swung({ swing: 0.05 })).toBe(false);
    expect(swung(null)).toBe(false);
  });
});

import { tension } from './tension.js';
import { crowdLevels } from '../fx/sound.js';

describe('crowd', () => {
  const sb = (o) => ({ started: true, legalBalls: 60, maxOvers: 20, wickets: 2, matchOver: false, ...o });
  it('tension rises with a close finish and the death overs, and is low when decided', () => {
    expect(tension(sb({ legalBalls: 110 }), { p: 0.5 })).toBeGreaterThan(tension(sb({ legalBalls: 110 }), { p: 0.97 }));
    expect(tension(sb({ legalBalls: 110, wickets: 6 }), null)).toBeGreaterThan(tension(sb({ legalBalls: 12, wickets: 0 }), null));
    for (const t of [tension(sb({}), { p: 0.5 }), tension({ started: false }, null)]) {
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1);
    }
  });
  it('a tenser match is louder and brighter', () => {
    expect(crowdLevels(0.9).gain).toBeGreaterThan(crowdLevels(0.1).gain);
    expect(crowdLevels(0.9).freq).toBeGreaterThan(crowdLevels(0.1).freq);
    expect(crowdLevels(NaN).gain).toBe(crowdLevels(0).gain);
  });
});
