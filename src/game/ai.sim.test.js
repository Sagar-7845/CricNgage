// Simulated innings: the AI bats 600 balls against scripted bowlers and keeps learning.
// Seeded rng so the results are the same on every run.
import { describe, expect, it } from 'vitest';
import { MAX_BAT_STREAK, createModel, decide, learn } from './ai.js';

const BALLS = 600;

/** Small seeded PRNG (mulberry32). */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulate(bowler, seed) {
  const rng = seeded(seed);
  const bowlerRng = seeded(seed + 1);
  let model = createModel();
  const picks = [];
  let runs = 0;
  let outs = 0;
  for (let i = 0; i < BALLS; i++) {
    const { pick } = decide(model, 'bowl', rng);
    const bowled = bowler(bowlerRng);
    if (pick === bowled) outs++;
    else runs += pick;
    picks.push(pick);
    model = learn(model, 'bowl', bowled, pick);
  }
  const share = (n) => picks.filter((p) => p === n).length / BALLS;
  let longest = 1;
  for (let i = 1, run = 1; i < picks.length; i++) {
    run = picks[i] === picks[i - 1] ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  return { picks, runs, outs, share, longest, outRate: outs / BALLS, runsPerBall: runs / BALLS };
}

const alwaysSix = () => 6;
const randomBowler = (rng) => 1 + Math.floor(rng() * 6);

describe('AI batting over 600 simulated balls', () => {
  describe('against a bowler who always bowls 6', () => {
    const sim = simulate(alwaysSix, 42);

    it('does not bat 6 more than 40% of the time', () => {
      expect(sim.share(6)).toBeLessThanOrEqual(0.4);
    });

    it('learns to stay away from 6, so it is rarely out', () => {
      expect(sim.share(6)).toBeLessThan(0.1);
      expect(sim.outRate).toBeLessThan(0.1);
    });

    it('still scores well by exploiting the read', () => {
      expect(sim.runsPerBall).toBeGreaterThan(3.5);
    });

    it(`never bats the same number more than ${MAX_BAT_STREAK} balls in a row`, () => {
      expect(sim.longest).toBeLessThanOrEqual(MAX_BAT_STREAK);
    });
  });

  describe('against a random bowler', () => {
    const sim = simulate(randomBowler, 7);

    it('does not collapse onto 6', () => {
      expect(sim.share(6)).toBeLessThanOrEqual(0.4);
    });

    it('uses every number', () => {
      for (let n = 1; n <= 6; n++) expect(sim.share(n)).toBeGreaterThan(0.02);
    });

    it('is out about as often as chance allows (1 in 6)', () => {
      expect(sim.outRate).toBeGreaterThan(0.1);
      expect(sim.outRate).toBeLessThan(0.24);
    });

    it(`never bats the same number more than ${MAX_BAT_STREAK} balls in a row`, () => {
      expect(sim.longest).toBeLessThanOrEqual(MAX_BAT_STREAK);
    });
  });
});
