// The AI opponent: an ensemble of six predictors (see predictors.js).
//
// - Each predictor gives a distribution over 1..6 for the player's next pick.
// - Each predictor's recent accuracy is tracked as an exponentially decayed average of the
//   probability it gave to the number the player actually picked.
// - Weights are those accuracy scores raised to SHARPNESS and normalised, so the best
//   recent performer dominates without silencing the rest.
// - Separate memories for when the player bats and when they bowl.
// - Bowling AI: bowls the number the player is most likely to pick.
//   Batting AI: bats the number with the highest expected runs, n * P(player does not bowl n).
// - With probability EXPLORE it plays a random "wildcard" number, so it is never fully predictable.
//
// Pure functions. The model is plain immutable data that round-trips through JSON.

import { randomPick } from './duel.js';
import { PREDICTORS, PREDICTOR_IDS, detectPattern } from './predictors.js';

export const MEMORY_VERSION = 2;
/** Each ball, a predictor's accuracy score keeps this share of its old value. */
export const DECAY = 0.8;
/** Exponent applied to accuracy scores before normalising into weights. */
export const SHARPNESS = 3;
/** Chance of a random wildcard pick. */
export const EXPLORE = 0.08;
/** Picks remembered per role. */
export const HISTORY_LIMIT = 300;

const SIDES = 6;
const STARTING_SCORE = 1 / SIDES;

function freshRole() {
  return {
    history: [],
    lastAiPick: null,
    scores: Object.fromEntries(PREDICTOR_IDS.map((id) => [id, STARTING_SCORE])),
  };
}

export function createModel() {
  return { version: MEMORY_VERSION, bat: freshRole(), bowl: freshRole() };
}

const isPick = (n) => Number.isInteger(n) && n >= 1 && n <= SIDES;

function sanitizeRole(raw) {
  const fresh = freshRole();
  if (!raw || typeof raw !== 'object') return fresh;
  const history = Array.isArray(raw.history) ? raw.history.filter(isPick).slice(-HISTORY_LIMIT) : [];
  const lastAiPick = isPick(raw.lastAiPick) ? raw.lastAiPick : null;
  const scores = { ...fresh.scores };
  for (const id of PREDICTOR_IDS) {
    const s = raw.scores?.[id];
    if (typeof s === 'number' && s > 0 && s <= 1) scores[id] = s;
  }
  return { history, lastAiPick, scores };
}

/** Accept anything (e.g. parsed localStorage) and return a valid model. */
export function sanitizeModel(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== MEMORY_VERSION) return createModel();
  return { version: MEMORY_VERSION, bat: sanitizeRole(raw.bat), bowl: sanitizeRole(raw.bowl) };
}

export function picksSeen(model) {
  return { bat: model.bat.history.length, bowl: model.bowl.history.length, total: model.bat.history.length + model.bowl.history.length };
}

/** Turn accuracy scores into weights that sum to 1. */
export function weightsFrom(scores) {
  const raw = PREDICTOR_IDS.map((id) => Math.max(scores[id], 1e-6) ** SHARPNESS);
  const total = raw.reduce((a, b) => a + b, 0);
  return Object.fromEntries(PREDICTOR_IDS.map((id, i) => [id, raw[i] / total]));
}

function contextFor(model, playerRole) {
  const mem = model[playerRole];
  return { history: mem.history, role: playerRole, lastAiPick: mem.lastAiPick };
}

/** Every predictor's distribution, the weights, and the blended distribution. */
export function analyse(model, playerRole) {
  const ctx = contextFor(model, playerRole);
  const predictions = Object.fromEntries(PREDICTORS.map((p) => [p.id, p.predict(ctx)]));
  const weights = weightsFrom(model[playerRole].scores);
  const distribution = Array.from({ length: SIDES }, (_, i) =>
    PREDICTOR_IDS.reduce((sum, id) => sum + weights[id] * predictions[id][i], 0),
  );
  return { predictions, weights, distribution, pattern: detectPattern(ctx.history) };
}

/** Expected runs for the AI batting each number: n * P(player does not bowl n). */
export function expectedRuns(bowlDistribution) {
  return bowlDistribution.map((p, i) => (i + 1) * (1 - p));
}

/** 1-based index of the largest value; ties broken with rng. */
export function argmax(values, rng = Math.random) {
  const best = Math.max(...values);
  const ties = [];
  values.forEach((v, i) => {
    if (Math.abs(v - best) < 1e-12) ties.push(i + 1);
  });
  return ties[Math.floor(rng() * ties.length)];
}

/** The predictor contributing most to the blended probability of `number`. */
export function driverFor({ predictions, weights }, number) {
  let best = PREDICTOR_IDS[0];
  for (const id of PREDICTOR_IDS) {
    if (weights[id] * predictions[id][number - 1] > weights[best] * predictions[best][number - 1]) best = id;
  }
  return best;
}

/**
 * Decide the AI's number for the next ball.
 * @param {'bat' | 'bowl'} playerRole the player's role this ball
 * @returns {{ pick, prediction, confidence, brain }}
 */
export function decide(model, playerRole, rng = Math.random, { explore = EXPLORE } = {}) {
  const analysis = analyse(model, playerRole);
  const { distribution } = analysis;
  const aiRole = playerRole === 'bat' ? 'bowl' : 'bat';
  const prediction = argmax(distribution, rng);
  const runs = aiRole === 'bat' ? expectedRuns(distribution) : null;

  const wildcard = rng() < explore;
  let pick;
  if (wildcard) pick = randomPick(rng);
  else if (aiRole === 'bowl') pick = prediction;
  else pick = argmax(runs, rng);

  return {
    pick,
    prediction,
    confidence: distribution[prediction - 1],
    brain: {
      playerRole,
      aiRole,
      pick,
      prediction,
      wildcard,
      driver: wildcard ? null : driverFor(analysis, prediction),
      weights: analysis.weights,
      distribution,
      expectedRuns: runs,
      pattern: analysis.pattern,
    },
  };
}

/**
 * Learn from the player's actual pick: score every predictor on what it said before
 * the pick, then add the pick to that role's history.
 */
export function learn(model, playerRole, playerPick, aiPick) {
  const mem = model[playerRole];
  const { predictions } = analyse(model, playerRole);
  const scores = Object.fromEntries(
    PREDICTOR_IDS.map((id) => [id, DECAY * mem.scores[id] + (1 - DECAY) * predictions[id][playerPick - 1]]),
  );
  return {
    ...model,
    [playerRole]: {
      history: [...mem.history, playerPick].slice(-HISTORY_LIMIT),
      lastAiPick: aiPick,
      scores,
    },
  };
}

/** Remember the AI's pick without learning from the player (used when the player timed out). */
export function noteAiPick(model, playerRole, aiPick) {
  return { ...model, [playerRole]: { ...model[playerRole], lastAiPick: aiPick } };
}

/** Summary of how well the AI read the player. */
export function readAccuracy(reads) {
  const total = reads.length;
  const correct = reads.filter((r) => r.correct).length;
  return { correct, total, rate: total === 0 ? 0 : correct / total };
}
