import { describe, expect, it } from 'vitest';
import { rankDeltas, ranksOf, tugShares } from './rankChange.js';

describe('rank changes', () => {
  it('shows who moved up and down', () => {
    const before = ranksOf([{ id: 'a', rank: 1 }, { id: 'b', rank: 2 }, { id: 'c', rank: 3 }]);
    const now = [{ id: 'b', rank: 1 }, { id: 'a', rank: 2 }, { id: 'c', rank: 3 }, { id: 'd', rank: 4 }];
    expect(rankDeltas(before, now)).toEqual({ b: 1, a: -1, c: 0, d: 0 });
  });
  it('is all zero with nothing before', () => {
    expect(rankDeltas(null, [{ id: 'a', rank: 1 }])).toEqual({ a: 0 });
  });
});

describe('team tug-of-war', () => {
  it('splits evenly with no points', () => {
    expect(tugShares([{ total: 0 }, { total: 0 }])).toEqual([50, 50]);
  });
  it('is proportional and sums to 100', () => {
    const s = tugShares([{ total: 300 }, { total: 100 }]);
    expect(s[0]).toBeCloseTo(75);
    expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(100);
  });
  it('never lets a side vanish', () => {
    const s = tugShares([{ total: 1000 }, { total: 1 }]);
    expect(s[1]).toBeGreaterThanOrEqual(7);
    expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(100);
  });
});
