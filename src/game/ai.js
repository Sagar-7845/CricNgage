// The AI opponent's read on the player.
// Predicts the player's next pick from a blend of:
//   - overall frequency of each number, and
//   - a first-order Markov model: what the player picked after their previous number.
// Pure functions; the model is immutable data. Randomness is injected via `rng`.

import { randomPick } from './duel.js';

const SIDES = 6;
/** Laplace smoothing so unseen numbers never have zero probability. */
const SMOOTHING = 1;
/** How many observed transitions before the Markov model gets half its maximum weight. */
const MARKOV_HALF_WEIGHT_AT = 3;
/** Upper bound on the Markov model's share of the blend. */
const MAX_MARKOV_WEIGHT = 0.7;
/** Chance the AI ignores its read and plays a random number, so it is never fully predictable. */
export const DEFAULT_EXPLORE = 0.15;

export function createModel() {
  return {
    counts: Array(SIDES).fill(0),
    transitions: Array.from({ length: SIDES }, () => Array(SIDES).fill(0)),
    last: null,
    total: 0,
  };
}

/** Record one of the player's picks. Returns a new model. */
export function recordPick(model, pick) {
  const i = pick - 1;
  const counts = model.counts.map((c, j) => (j === i ? c + 1 : c));
  const transitions =
    model.last === null
      ? model.transitions
      : model.transitions.map((row, r) =>
          r === model.last - 1 ? row.map((c, j) => (j === i ? c + 1 : c)) : row,
        );
  return { counts, transitions, last: pick, total: model.total + 1 };
}

function smoothed(row) {
  const total = row.reduce((a, b) => a + b, 0);
  return row.map((c) => (c + SMOOTHING) / (total + SMOOTHING * SIDES));
}

/** How much weight the Markov model gets for the current context. */
export function markovWeight(model) {
  if (model.last === null) return 0;
  const n = model.transitions[model.last - 1].reduce((a, b) => a + b, 0);
  return (MAX_MARKOV_WEIGHT * n) / (n + MARKOV_HALF_WEIGHT_AT);
}

/** Probability the player picks each of 1..6 next (index 0 is the number 1). */
export function predictDistribution(model) {
  const freq = smoothed(model.counts);
  const w = markovWeight(model);
  if (w === 0) return freq;
  const markov = smoothed(model.transitions[model.last - 1]);
  return freq.map((f, i) => (1 - w) * f + w * markov[i]);
}

/** The single most likely next pick, with ties broken at random. */
export function predict(model, rng = Math.random) {
  const distribution = predictDistribution(model);
  const best = Math.max(...distribution);
  const candidates = distribution
    .map((p, i) => (Math.abs(p - best) < 1e-12 ? i + 1 : null))
    .filter((n) => n !== null);
  const pick = candidates[Math.floor(rng() * candidates.length)];
  return { pick, confidence: best, distribution };
}

function weightedChoice(weights, rng) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i + 1;
  }
  return weights.length;
}

/**
 * Choose the AI's number for the next ball.
 * Bowling: bowl the prediction (to get the player out).
 * Batting: avoid the prediction, favouring bigger numbers the player is unlikely to pick.
 * With probability `explore`, play a random number instead.
 *
 * @param {'bat' | 'bowl'} aiRole
 * @returns {{ pick: number, prediction: number, confidence: number }}
 */
export function chooseAiMove(model, aiRole, rng = Math.random, { explore = DEFAULT_EXPLORE } = {}) {
  const read = predict(model, rng);
  const base = { prediction: read.pick, confidence: read.confidence };

  if (rng() < explore) return { ...base, pick: randomPick(rng) };
  if (aiRole === 'bowl') return { ...base, pick: read.pick };

  const weights = read.distribution.map((p, i) =>
    i + 1 === read.pick ? 0 : (i + 1) * (1 - p) ** 3,
  );
  return { ...base, pick: weightedChoice(weights, rng) };
}

/** Summary of how well the AI read the player. */
export function readAccuracy(reads) {
  const total = reads.length;
  const correct = reads.filter((r) => r.correct).length;
  return { correct, total, rate: total === 0 ? 0 : correct / total };
}
