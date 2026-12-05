import { describe, expect, it } from 'vitest';
import {
  PREDICTORS,
  adaptation,
  detectPattern,
  frequency,
  habits,
  markov1,
  markov2,
  pattern,
  predictorIdsFor,
  secondGuess,
} from './predictors.js';

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const top = (dist) => dist.indexOf(Math.max(...dist)) + 1;
const ctx = (history, extra = {}) => ({ history, role: 'bowl', lastAiPick: null, ...extra });

describe('every predictor', () => {
  const contexts = [
    ctx([]),
    ctx([3]),
    ctx([1, 2, 3, 4, 5], { role: 'bat', lastAiPick: 2 }),
    ctx([6, 6, 6, 1, 6, 2, 6, 6], { lastAiPick: 6, aiPicks: [5, 5, 4, 5] }),
  ];

  it.each(PREDICTORS.map((p) => [p.id, p.predict]))('%s returns a valid distribution', (_, predict) => {
    for (const c of contexts) {
      const dist = predict(c);
      expect(dist).toHaveLength(6);
      dist.forEach((p) => expect(p).toBeGreaterThan(0));
      expect(sum(dist)).toBeCloseTo(1);
    }
  });

  it.each(PREDICTORS.map((p) => [p.id, p.predict]))('%s is uniform with no history', (_, predict) => {
    if (predict === habits) return; // habits has an opinion even with no history (see below)
    predict(ctx([])).forEach((p) => expect(p).toBeCloseTo(1 / 6));
  });
});

describe('frequency', () => {
  it('favours the most picked number', () => {
    expect(top(frequency(ctx([2, 5, 5, 1, 5])))).toBe(5);
  });
});

describe('markov1', () => {
  it('predicts what followed the previous number', () => {
    // After 3 the player has always gone to 6, even though 1 is more frequent overall.
    const dist = markov1(ctx([1, 1, 3, 6, 1, 1, 3, 6, 1, 3]));
    expect(top(dist)).toBe(6);
  });
});

describe('markov2', () => {
  it('uses the last two picks as context', () => {
    // After 2 the player goes to 4 or 5; after (1, 2) it is always 5.
    const h = [1, 2, 5, 3, 2, 4, 1, 2, 5, 3, 2, 4, 1, 2];
    expect(top(markov2(ctx(h)))).toBe(5);
    expect(top(markov2(ctx([...h.slice(0, -2), 3, 2])))).toBe(4);
  });
});

describe('habits', () => {
  it('favours 4 and 6 when batting', () => {
    const dist = habits(ctx([], { role: 'bat' }));
    expect(dist[3]).toBeGreaterThan(dist[0]);
    expect(dist[5]).toBeGreaterThan(dist[3]);
  });

  it('expects no repeat and a move of plus or minus 1', () => {
    const dist = habits(ctx([3]));
    expect(dist[2]).toBeLessThan(dist[0]); // repeat 3 is least likely
    expect(dist[1]).toBeGreaterThan(dist[0]); // 2 and 4 favoured
    expect(dist[3]).toBeGreaterThan(dist[5]);
  });
});

describe('detectPattern and pattern', () => {
  it('finds repeats', () => {
    expect(detectPattern([1, 5, 4, 4, 4])).toMatchObject({ kind: 'repeat', next: 4, evidence: 3 });
  });

  it('finds step sequences', () => {
    expect(detectPattern([6, 1, 2, 3])).toMatchObject({ kind: 'step', step: 1, next: 4 });
    expect(detectPattern([6, 4, 2])).toBeNull(); // next would be 0
    expect(detectPattern([2, 6, 5, 4])).toMatchObject({ kind: 'step', step: -1, next: 3, evidence: 3 });
  });

  it('finds cycles of period 2 and 3', () => {
    expect(detectPattern([2, 5, 2, 5])).toMatchObject({ kind: 'cycle', period: 2, next: 2 });
    expect(detectPattern([1, 3, 6, 1, 3])).toMatchObject({ kind: 'cycle', period: 3, next: 6 });
  });

  it('only looks at the last 5 picks', () => {
    expect(detectPattern([4, 4, 4, 4, 1, 6, 2, 5, 3])).toBeNull();
  });

  it('finds nothing in noise', () => {
    expect(detectPattern([3, 1, 6, 2, 5])).toBeNull();
    expect(detectPattern([4])).toBeNull();
  });

  it('peaks on the pattern continuation, more with more evidence', () => {
    const short = pattern(ctx([2, 3, 4]));
    const long = pattern(ctx([1, 2, 3, 4, 5]));
    expect(top(short)).toBe(5);
    expect(top(long)).toBe(6);
    expect(long[5]).toBeGreaterThan(short[4]);
  });
});

describe('secondGuess', () => {
  it('assumes the player avoids the AI number from last ball', () => {
    const dist = secondGuess(ctx([1], { lastAiPick: 5 }));
    expect(dist[4]).toBeLessThan(dist[0]);
    [0, 1, 2, 3, 5].forEach((i) => expect(dist[i]).toBeCloseTo(dist[0]));
  });
});

describe('adaptation', () => {
  it('expects the player to bowl what the AI has batted most lately', () => {
    const dist = adaptation(ctx([], { aiPicks: [1, 1, 1, 1, 1, 1, 5, 5, 5, 2] }));
    expect(top(dist)).toBe(5); // only the last 6 AI bats count: 1, 1, 5, 5, 5, 2
    expect(dist[4]).toBeGreaterThan(dist[0]);
  });

  it('is uniform before the AI has batted', () => {
    adaptation(ctx([])).forEach((p) => expect(p).toBeCloseTo(1 / 6));
  });

  it('is only in the bowling ensemble', () => {
    expect(predictorIdsFor('bowl')).toContain('adaptation');
    expect(predictorIdsFor('bat')).not.toContain('adaptation');
    expect(predictorIdsFor('bat')).toHaveLength(6);
  });
});
