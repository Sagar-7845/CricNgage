import { describe, expect, it } from 'vitest';
import {
  chooseAiMove,
  createModel,
  markovWeight,
  predict,
  predictDistribution,
  readAccuracy,
  recordPick,
} from './ai.js';

const feed = (picks, model = createModel()) => picks.reduce(recordPick, model);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

/** Deterministic rng that cycles through the given values. */
const seq = (...values) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe('model', () => {
  it('starts uniform', () => {
    const dist = predictDistribution(createModel());
    dist.forEach((p) => expect(p).toBeCloseTo(1 / 6));
  });

  it('records counts and transitions immutably', () => {
    const m0 = createModel();
    const m1 = recordPick(m0, 3);
    const m2 = recordPick(m1, 5);
    expect(m0.total).toBe(0);
    expect(m2.counts).toEqual([0, 0, 1, 0, 1, 0]);
    expect(m2.transitions[2]).toEqual([0, 0, 0, 0, 1, 0]);
    expect(m2.last).toBe(5);
  });

  it('always returns a probability distribution', () => {
    const m = feed([1, 4, 4, 2, 6, 6, 6, 3]);
    expect(sum(predictDistribution(m))).toBeCloseTo(1);
  });

  it('gives the Markov model more weight as transitions are observed', () => {
    expect(markovWeight(createModel())).toBe(0);
    // Context is the last pick (2); one 2 -> 5 transition seen vs three.
    const few = markovWeight(feed([2, 5, 2]));
    const many = markovWeight(feed([2, 5, 2, 5, 2, 5, 2]));
    expect(few).toBeGreaterThan(0);
    expect(many).toBeGreaterThan(few);
    expect(many).toBeLessThan(1);
  });
});

describe('predict', () => {
  it('learns a favourite number from frequency', () => {
    const m = feed([4, 4, 1, 4, 6, 4]);
    expect(predict(m).pick).toBe(4);
  });

  it('learns a sequence from transitions even when frequencies are equal', () => {
    // 1 -> 2 -> 3 -> 1 ... all numbers equally frequent; only the Markov context separates them.
    const m = feed([1, 2, 3, 1, 2, 3, 1, 2, 3, 1]);
    expect(predict(m).pick).toBe(2);
    expect(predict(recordPick(m, 2)).pick).toBe(3);
  });

  it('reports confidence as the probability of its pick', () => {
    const m = feed([5, 5, 5, 5]);
    const read = predict(m);
    expect(read.confidence).toBeCloseTo(read.distribution[4]);
    expect(read.confidence).toBeGreaterThan(1 / 6);
  });

  it('breaks ties with the rng', () => {
    expect(predict(createModel(), () => 0).pick).toBe(1);
    expect(predict(createModel(), () => 0.99).pick).toBe(6);
  });
});

describe('chooseAiMove', () => {
  const model = feed([4, 4, 4, 4, 4]);

  it('bowls its prediction', () => {
    const move = chooseAiMove(model, 'bowl', Math.random, { explore: 0 });
    expect(move.prediction).toBe(4);
    expect(move.pick).toBe(4);
  });

  it('avoids its prediction when batting', () => {
    for (let i = 0; i < 200; i++) {
      const move = chooseAiMove(model, 'bat', Math.random, { explore: 0 });
      expect(move.pick).not.toBe(4);
      expect(move.pick).toBeGreaterThanOrEqual(1);
      expect(move.pick).toBeLessThanOrEqual(6);
    }
  });

  it('sometimes plays a random number so it is not fully predictable', () => {
    // rng: tie-break 0, explore roll 0 (< 0.15 so explore), random pick 0.5 -> 4... use 0.99 -> 6
    const move = chooseAiMove(model, 'bowl', seq(0, 0, 0.99));
    expect(move.prediction).toBe(4);
    expect(move.pick).toBe(6);
  });
});

describe('readAccuracy', () => {
  it('summarises correct reads', () => {
    expect(readAccuracy([])).toEqual({ correct: 0, total: 0, rate: 0 });
    expect(readAccuracy([{ correct: true }, { correct: false }, { correct: true }, { correct: true }]))
      .toEqual({ correct: 3, total: 4, rate: 0.75 });
  });
});
