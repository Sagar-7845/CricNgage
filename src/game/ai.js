// The AI opponent: an ensemble of predictors (see predictors.js).
//
// - Each predictor gives a distribution over 1..6 for the player's next pick.
// - Each predictor's recent accuracy is tracked as an exponentially decayed average of the
//   probability it gave to the number the player actually picked.
// - Weights are those accuracy scores raised to SHARPNESS and normalised, so the best
//   recent performer dominates without silencing the rest.
// - Separate memories for when the player bats and when they bowl. The bowling ensemble
//   also includes the adaptation predictor (the player bowling what the AI has been batting).
//
// Bowling AI: bowls the number the player is most likely to pick (or, with probability
// EXPLORE, a random wildcard).
//
// Batting AI: samples from a blend of
//   safe    P(n) proportional to 1/n, a mixed strategy that cannot be farmed by a fixed bowler
//   exploit softmax over expected runs n * P(player does not bowl n), temperature BAT_TEMPERATURE
// The exploit share grows with the AI's confidence: how far its top predicted probability sits
// above uniform (1/6), reaching 100% at FULL_EXPLOIT_GAP. It never bats the same number more
// than MAX_BAT_STREAK balls in a row.
//
// Pure functions. The model is plain immutable data that round-trips through JSON.

import { randomPick } from './duel.js';
import { detectPattern, predictorIdsFor, predictorsFor } from './predictors.js';

export const MEMORY_VERSION = 2;
/** Each ball, a predictor's accuracy score keeps this share of its old value. */
export const DECAY = 0.8;
/** Exponent applied to accuracy scores before normalising into weights. */
export const SHARPNESS = 3;
/** Chance of a random wildcard pick when bowling. */
export const EXPLORE = 0.08;
/** Picks remembered per role. */
export const HISTORY_LIMIT = 300;
/** AI picks remembered per role (for the adaptation predictor and the streak rule). */
export const AI_PICKS_LIMIT = 30;
/** Softmax temperature over expected runs for the exploit batting strategy. */
export const BAT_TEMPERATURE = 1;
/** Confidence gap above uniform at which batting is fully exploit. */
export const FULL_EXPLOIT_GAP = 0.2;
/** The AI never bats the same number more than this many balls in a row. */
export const MAX_BAT_STREAK = 3;

const SIDES = 6;
const UNIFORM = 1 / SIDES;
const STARTING_SCORE = UNIFORM;

function freshRole(playerRole) {
  return {
    history: [],
    aiPicks: [],
    lastAiPick: null,
    scores: Object.fromEntries(predictorIdsFor(playerRole).map((id) => [id, STARTING_SCORE])),
  };
}

export function createModel() {
  return { version: MEMORY_VERSION, bat: freshRole('bat'), bowl: freshRole('bowl') };
}

const isPick = (n) => Number.isInteger(n) && n >= 1 && n <= SIDES;

function sanitizeRole(raw, playerRole) {
  const fresh = freshRole(playerRole);
  if (!raw || typeof raw !== 'object') return fresh;
  const history = Array.isArray(raw.history) ? raw.history.filter(isPick).slice(-HISTORY_LIMIT) : [];
  const aiPicks = Array.isArray(raw.aiPicks) ? raw.aiPicks.filter(isPick).slice(-AI_PICKS_LIMIT) : [];
  const lastAiPick = isPick(raw.lastAiPick) ? raw.lastAiPick : null;
  const scores = { ...fresh.scores };
  for (const id of Object.keys(scores)) {
    const s = raw.scores?.[id];
    if (typeof s === 'number' && s > 0 && s <= 1) scores[id] = s;
  }
  return { history, aiPicks, lastAiPick, scores };
}

/**
 * Accept anything (e.g. parsed localStorage) and return a valid model. Memories saved before a
 * predictor was added keep their history; the new predictor starts at the default score.
 */
export function sanitizeModel(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== MEMORY_VERSION) return createModel();
  return { version: MEMORY_VERSION, bat: sanitizeRole(raw.bat, 'bat'), bowl: sanitizeRole(raw.bowl, 'bowl') };
}

export function picksSeen(model) {
  return { bat: model.bat.history.length, bowl: model.bowl.history.length, total: model.bat.history.length + model.bowl.history.length };
}

/** Turn accuracy scores into weights that sum to 1 (one weight per key in `scores`). */
export function weightsFrom(scores) {
  const ids = Object.keys(scores);
  const raw = ids.map((id) => Math.max(scores[id], 1e-6) ** SHARPNESS);
  const total = raw.reduce((a, b) => a + b, 0);
  return Object.fromEntries(ids.map((id, i) => [id, raw[i] / total]));
}

function contextFor(model, playerRole) {
  const mem = model[playerRole];
  return { history: mem.history, role: playerRole, lastAiPick: mem.lastAiPick, aiPicks: mem.aiPicks };
}

/** Every predictor's distribution, the weights, and the blended distribution. */
export function analyse(model, playerRole) {
  const ctx = contextFor(model, playerRole);
  const ids = predictorIdsFor(playerRole);
  const predictions = Object.fromEntries(predictorsFor(playerRole).map((p) => [p.id, p.predict(ctx)]));
  const weights = weightsFrom(model[playerRole].scores);
  const distribution = Array.from({ length: SIDES }, (_, i) =>
    ids.reduce((sum, id) => sum + weights[id] * predictions[id][i], 0),
  );
  return { predictions, weights, distribution, pattern: detectPattern(ctx.history) };
}

/** Expected runs for the AI batting each number: n * P(player does not bowl n). */
export function expectedRuns(bowlDistribution) {
  return bowlDistribution.map((p, i) => (i + 1) * (1 - p));
}

function normalize(values) {
  const total = values.reduce((a, b) => a + b, 0);
  return values.map((v) => v / total);
}

export function softmax(values, temperature) {
  const max = Math.max(...values);
  return normalize(values.map((v) => Math.exp((v - max) / temperature)));
}

/** The safe batting mix: P(n) proportional to 1/n. */
export const SAFE_BAT_MIX = normalize(Array.from({ length: SIDES }, (_, i) => 1 / (i + 1)));

/** Share of exploit in the batting blend, from the read's top probability. */
export function exploitShare(readDistribution) {
  const gap = Math.max(...readDistribution) - UNIFORM;
  return Math.min(Math.max(gap / FULL_EXPLOIT_GAP, 0), 1);
}

/** The number the AI may not bat because it has batted it MAX_BAT_STREAK balls running, or null. */
export function blockedByStreak(aiPicks, limit = MAX_BAT_STREAK) {
  if (aiPicks.length < limit) return null;
  const tail = aiPicks.slice(-limit);
  return tail.every((n) => n === tail[0]) ? tail[0] : null;
}

/**
 * The AI's batting distribution given its read on the player's bowling.
 * @returns {{ expectedRuns, safe, exploit, exploitWeight, final, blocked }}
 */
export function battingPlan(readDistribution, recentAiPicks = []) {
  const runs = expectedRuns(readDistribution);
  const safe = SAFE_BAT_MIX;
  const exploit = softmax(runs, BAT_TEMPERATURE);
  const exploitWeight = exploitShare(readDistribution);
  let final = safe.map((s, i) => (1 - exploitWeight) * s + exploitWeight * exploit[i]);
  const blocked = blockedByStreak(recentAiPicks);
  if (blocked) final = normalize(final.map((p, i) => (i + 1 === blocked ? 0 : p)));
  return { expectedRuns: runs, safe, exploit, exploitWeight, final, blocked };
}

/** Draw a number 1..6 from a distribution. */
export function sample(distribution, rng = Math.random) {
  let r = rng();
  for (let i = 0; i < distribution.length; i++) {
    r -= distribution[i];
    if (r < 0) return i + 1;
  }
  // Floating point leftovers: return the last number with any probability.
  for (let i = distribution.length - 1; i >= 0; i--) if (distribution[i] > 0) return i + 1;
  return distribution.length;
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
  const ids = Object.keys(weights);
  let best = ids[0];
  for (const id of ids) {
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

  let pick;
  let wildcard = false;
  let batting = null;
  if (aiRole === 'bowl') {
    wildcard = rng() < explore;
    pick = wildcard ? randomPick(rng) : prediction;
  } else {
    batting = battingPlan(distribution, model[playerRole].aiPicks);
    pick = sample(batting.final, rng);
  }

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
      expectedRuns: batting ? batting.expectedRuns : null,
      batting,
      pattern: analysis.pattern,
    },
  };
}

function withAiPick(mem, aiPick) {
  return { aiPicks: [...mem.aiPicks, aiPick].slice(-AI_PICKS_LIMIT), lastAiPick: aiPick };
}

/**
 * Learn from the player's actual pick: score every predictor on what it said before
 * the pick, then add the pick to that role's history.
 */
export function learn(model, playerRole, playerPick, aiPick) {
  const mem = model[playerRole];
  const { predictions } = analyse(model, playerRole);
  const scores = Object.fromEntries(
    Object.keys(mem.scores).map((id) => [id, DECAY * mem.scores[id] + (1 - DECAY) * predictions[id][playerPick - 1]]),
  );
  return {
    ...model,
    [playerRole]: {
      history: [...mem.history, playerPick].slice(-HISTORY_LIMIT),
      ...withAiPick(mem, aiPick),
      scores,
    },
  };
}

/** Remember the AI's pick without learning from the player (used when the player timed out). */
export function noteAiPick(model, playerRole, aiPick) {
  const mem = model[playerRole];
  return { ...model, [playerRole]: { ...mem, ...withAiPick(mem, aiPick) } };
}

/** Summary of how well the AI read the player. */
export function readAccuracy(reads) {
  const total = reads.length;
  const correct = reads.filter((r) => r.correct).length;
  return { correct, total, rate: total === 0 ? 0 : correct / total };
}
