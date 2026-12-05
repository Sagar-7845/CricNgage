import { describe, expect, it } from 'vitest';
import {
  DECAY,
  analyse,
  argmax,
  createModel,
  decide,
  expectedRuns,
  learn,
  noteAiPick,
  picksSeen,
  readAccuracy,
  sanitizeModel,
  weightsFrom,
} from './ai.js';
import { PREDICTOR_IDS } from './predictors.js';

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const teach = (picks, role = 'bat', model = createModel(), aiPick = 1) =>
  picks.reduce((m, p) => learn(m, role, p, aiPick), model);
const noExplore = { explore: 0 };

describe('expectedRuns', () => {
  it('is n times the chance the player does not bowl n', () => {
    const runs = expectedRuns([0.5, 0.1, 0.1, 0.1, 0.1, 0.1]);
    expect(runs[0]).toBeCloseTo(0.5);
    expect(runs[5]).toBeCloseTo(5.4);
  });

  it('prefers a slightly riskier big number over a safe small one', () => {
    // 6 is the player's most likely bowl (0.25) but 6 * 0.75 = 4.5 beats 5 * 0.85 = 4.25.
    const dist = [0.15, 0.15, 0.15, 0.15, 0.15, 0.25];
    expect(argmax(expectedRuns(dist))).toBe(6);
  });

  it('steers away from a number the player is very likely to bowl', () => {
    // 6 * 0.4 = 2.4 loses to 5 * 0.9 = 4.5.
    const dist = [0.1, 0.1, 0.1, 0.1, 0.1, 0.6];
    expect(argmax(expectedRuns(dist))).toBe(5);
  });
});

describe('weights', () => {
  it('start equal and sum to 1', () => {
    const w = weightsFrom(createModel().bat.scores);
    expect(sum(Object.values(w))).toBeCloseTo(1);
    PREDICTOR_IDS.forEach((id) => expect(w[id]).toBeCloseTo(1 / 6));
  });

  it('let the most accurate predictor dominate', () => {
    const scores = Object.fromEntries(PREDICTOR_IDS.map((id) => [id, 0.17]));
    scores.markov2 = 0.6;
    const w = weightsFrom(scores);
    expect(w.markov2).toBeGreaterThan(0.8);
  });
});

describe('learn', () => {
  it('records picks per role and updates scores with exponential decay', () => {
    const m0 = createModel();
    const before = analyse(m0, 'bowl').predictions;
    const m1 = learn(m0, 'bowl', 4, 2);
    expect(m1.bowl.history).toEqual([4]);
    expect(m1.bowl.lastAiPick).toBe(2);
    expect(m1.bat).toBe(m0.bat); // the other role is untouched
    for (const id of PREDICTOR_IDS) {
      expect(m1.bowl.scores[id]).toBeCloseTo(DECAY * m0.bowl.scores[id] + (1 - DECAY) * before[id][3]);
    }
    expect(m0.bowl.history).toEqual([]); // immutable
  });

  it('shifts weight to the predictor that keeps being right', () => {
    // A strict 1-2-3 cycle: markov and pattern predictors nail it, habits likes +1 too.
    const cycle = Array.from({ length: 30 }, (_, i) => (i % 3) + 1);
    const { weights } = analyse(teach(cycle, 'bowl'), 'bowl');
    const best = PREDICTOR_IDS.reduce((a, b) => (weights[a] > weights[b] ? a : b));
    expect(['markov1', 'markov2', 'pattern']).toContain(best);
    expect(weights.frequency).toBeLessThan(0.1);
    expect(weights.secondGuess).toBeLessThan(0.1);
  });

  it('keeps batting and bowling histories apart', () => {
    let m = teach([6, 6, 6, 6, 6, 6], 'bat');
    m = teach([1, 1, 1], 'bowl', m);
    expect(picksSeen(m)).toEqual({ bat: 6, bowl: 3, total: 9 });
    expect(argmax(analyse(m, 'bat').distribution)).toBe(6);
  });

  it('noteAiPick only remembers the AI pick', () => {
    const m = noteAiPick(createModel(), 'bat', 3);
    expect(m.bat.lastAiPick).toBe(3);
    expect(m.bat.history).toEqual([]);
  });
});

describe('decide', () => {
  const sixHitter = teach([6, 6, 4, 6, 6, 6, 3, 6, 6, 6], 'bat');

  it('bowls the number the player is most likely to pick', () => {
    const d = decide(sixHitter, 'bat', Math.random, noExplore);
    expect(d.brain.aiRole).toBe('bowl');
    expect(d.prediction).toBe(6);
    expect(d.pick).toBe(6);
    expect(d.confidence).toBeCloseTo(d.brain.distribution[5]);
  });

  it('bats the number with the highest expected runs', () => {
    const bowler = teach([6, 6, 6, 6, 5, 6, 6, 6, 6, 6], 'bowl');
    const d = decide(bowler, 'bowl', Math.random, noExplore);
    expect(d.brain.aiRole).toBe('bat');
    expect(d.prediction).toBe(6);
    const runs = d.brain.expectedRuns;
    expect(runs[d.pick - 1]).toBe(Math.max(...runs));
    expect(d.pick).not.toBe(6);
  });

  it('reports a driver, weights and a blended distribution', () => {
    const d = decide(sixHitter, 'bat', Math.random, noExplore);
    expect(PREDICTOR_IDS).toContain(d.brain.driver);
    expect(sum(Object.values(d.brain.weights))).toBeCloseTo(1);
    expect(sum(d.brain.distribution)).toBeCloseTo(1);
    expect(d.brain.wildcard).toBe(false);
  });

  it('sometimes plays a random wildcard number', () => {
    // rng order: prediction tie-break, explore roll, random pick.
    const values = [0, 0, 0.0];
    let i = 0;
    const d = decide(sixHitter, 'bat', () => values[i++], { explore: 0.5 });
    expect(d.brain.wildcard).toBe(true);
    expect(d.brain.driver).toBeNull();
    expect(d.pick).toBe(1);
    expect(d.prediction).toBe(6);
  });
});

describe('sanitizeModel', () => {
  it('round-trips a real model through JSON', () => {
    const m = teach([1, 2, 3], 'bat');
    expect(sanitizeModel(JSON.parse(JSON.stringify(m)))).toEqual(m);
  });

  it('rejects junk and old versions', () => {
    expect(sanitizeModel(null)).toEqual(createModel());
    expect(sanitizeModel({ version: 1, counts: [] })).toEqual(createModel());
  });

  it('drops invalid picks and scores', () => {
    const m = sanitizeModel({ version: 2, bat: { history: [1, 9, 'x', 3], lastAiPick: 0, scores: { habits: -1, pattern: 0.5 } } });
    expect(m.bat.history).toEqual([1, 3]);
    expect(m.bat.lastAiPick).toBeNull();
    expect(m.bat.scores.habits).toBeCloseTo(1 / 6);
    expect(m.bat.scores.pattern).toBe(0.5);
    expect(m.bowl).toEqual(createModel().bowl);
  });
});

describe('readAccuracy', () => {
  it('summarises correct reads', () => {
    expect(readAccuracy([])).toEqual({ correct: 0, total: 0, rate: 0 });
    expect(readAccuracy([{ correct: true }, { correct: false }, { correct: true }, { correct: true }]))
      .toEqual({ correct: 3, total: 4, rate: 0.75 });
  });
});
