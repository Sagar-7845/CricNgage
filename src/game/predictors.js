// The AI's six predictors. Each one looks at the player's past picks (for one role)
// and returns a probability distribution over 1..6 for the next pick: an array of six
// numbers summing to 1, where index 0 is the number 1.
//
// Context passed to every predictor:
//   history     number[]       the player's picks in this role, oldest first
//   role        'bat' | 'bowl' the player's role for the pick being predicted
//   lastAiPick  number | null  what the AI played on the previous ball in this role
//   aiPicks     number[]       the AI's recent picks in this role, oldest first
//
// Pure functions, no randomness.

const SIDES = 6;

export function uniform() {
  return Array(SIDES).fill(1 / SIDES);
}

export function normalize(weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return uniform();
  return weights.map((w) => w / total);
}

function smoothCounts(counts, alpha) {
  return normalize(counts.map((c) => c + alpha));
}

/** 1. Overall frequency of each number. */
export function frequency({ history }) {
  const counts = Array(SIDES).fill(0);
  for (const pick of history) counts[pick - 1] += 1;
  return smoothCounts(counts, 1);
}

/** 2. First-order Markov: what the player picked after their previous number. */
export function markov1({ history }) {
  if (history.length < 1) return uniform();
  const last = history[history.length - 1];
  const counts = Array(SIDES).fill(0);
  for (let i = 0; i < history.length - 1; i++) {
    if (history[i] === last) counts[history[i + 1] - 1] += 1;
  }
  return smoothCounts(counts, 0.5);
}

/** 3. Second-order Markov: what the player picked after their last two numbers. */
export function markov2({ history }) {
  if (history.length < 2) return uniform();
  const a = history[history.length - 2];
  const b = history[history.length - 1];
  const counts = Array(SIDES).fill(0);
  for (let i = 0; i < history.length - 2; i++) {
    if (history[i] === a && history[i + 1] === b) counts[history[i + 2] - 1] += 1;
  }
  return smoothCounts(counts, 0.5);
}

/**
 * 4. Human-habits prior: people rarely repeat a number twice in a row, favour 4 and 6
 * when batting, and often move by +1 or -1 from their last number.
 */
export const HABITS = {
  repeat: 0.35,
  neighbour: 1.5,
  battingFour: 1.5,
  battingSix: 1.7,
};

export function habits({ history, role }) {
  const w = Array(SIDES).fill(1);
  if (role === 'bat') {
    w[3] *= HABITS.battingFour;
    w[5] *= HABITS.battingSix;
  }
  const last = history[history.length - 1];
  if (last) {
    w[last - 1] *= HABITS.repeat;
    if (last > 1) w[last - 2] *= HABITS.neighbour;
    if (last < SIDES) w[last] *= HABITS.neighbour;
  }
  return normalize(w);
}

/** How far back the pattern detector looks. */
export const PATTERN_WINDOW = 5;

/**
 * Look for a repeat (4, 4), a cycle (2, 5, 2, 5 or 1, 3, 6, 1, 3) or a step sequence
 * (2, 3, 4 or 6, 4, 2) at the end of the last five picks.
 * Returns the strongest pattern found, or null. `evidence` is how many picks fit it.
 */
export function detectPattern(history) {
  const h = history.slice(-PATTERN_WINDOW);
  const n = h.length;
  if (n < 2) return null;
  const last = h[n - 1];
  const candidates = [];

  // Repeat: the same number at the end, at least twice.
  let run = 1;
  while (run < n && h[n - 1 - run] === last) run++;
  if (run >= 2) candidates.push({ kind: 'repeat', next: last, evidence: run });

  // Step: a constant non-zero difference over at least three picks.
  if (n >= 3) {
    const d = h[n - 1] - h[n - 2];
    if (d !== 0) {
      let len = 2;
      while (len < n && h[n - len] - h[n - len - 1] === d) len++;
      const next = last + d;
      if (len >= 3 && next >= 1 && next <= SIDES) {
        candidates.push({ kind: 'step', step: d, next, evidence: len });
      }
    }
  }

  // Cycle of period 2 or 3 that is not just a repeat, seen at least once and a bit.
  for (const period of [2, 3]) {
    if (n < period + 2) continue;
    const unit = h.slice(n - period);
    if (new Set(unit).size < 2) continue;
    let matches = 0;
    while (period + matches < n && h[n - 1 - matches] === h[n - 1 - matches - period]) matches++;
    if (matches >= 2) {
      candidates.push({ kind: 'cycle', period, next: h[n - period], evidence: period + matches });
    }
  }

  if (candidates.length === 0) return null;
  return candidates.reduce((best, c) => (c.evidence > best.evidence ? c : best));
}

/** 5. Pattern detector: bets on the detected pattern continuing. */
export function pattern({ history }) {
  const found = detectPattern(history);
  if (!found) return uniform();
  const peak = Math.min(0.35 + 0.1 * found.evidence, 0.8);
  return Array.from({ length: SIDES }, (_, i) => (i + 1 === found.next ? peak : (1 - peak) / (SIDES - 1)));
}

/** 6. Second guess: assumes the player avoids whatever the AI played last ball. */
export const SECOND_GUESS_AVOID = 0.15;

export function secondGuess({ lastAiPick }) {
  if (!lastAiPick) return uniform();
  return normalize(Array.from({ length: SIDES }, (_, i) => (i + 1 === lastAiPick ? SECOND_GUESS_AVOID : 1)));
}

/** How many recent AI bats the adaptation predictor looks at. */
export const ADAPTATION_WINDOW = 6;

/**
 * 7. Adaptation (bowling only): assumes the player has noticed what the AI bats and
 * bowls the numbers it has batted most often in recent balls.
 */
export function adaptation({ aiPicks = [] }) {
  const recent = aiPicks.slice(-ADAPTATION_WINDOW);
  if (recent.length === 0) return uniform();
  const counts = Array(SIDES).fill(0);
  for (const pick of recent) counts[pick - 1] += 1;
  return smoothCounts(counts, 0.5);
}

const BOTH = ['bat', 'bowl'];

/** `roles` lists the player roles whose ensemble includes the predictor. */
export const PREDICTORS = [
  { id: 'frequency', name: 'Frequency', about: 'How often you pick each number', predict: frequency, roles: BOTH },
  { id: 'markov1', name: 'Markov 1', about: 'What you pick after your last number', predict: markov1, roles: BOTH },
  { id: 'markov2', name: 'Markov 2', about: 'What you pick after your last two', predict: markov2, roles: BOTH },
  { id: 'habits', name: 'Human habits', about: 'No repeats, 4s and 6s when batting, plus or minus 1', predict: habits, roles: BOTH },
  { id: 'pattern', name: 'Pattern', about: 'Repeats, cycles and steps in your last 5', predict: pattern, roles: BOTH },
  { id: 'secondGuess', name: 'Second guess', about: 'Assumes you dodge its last number', predict: secondGuess, roles: BOTH },
  { id: 'adaptation', name: 'Adaptation', about: 'Assumes you bowl what it has batted lately', predict: adaptation, roles: ['bowl'] },
];

export const PREDICTOR_IDS = PREDICTORS.map((p) => p.id);

/** The predictors in the ensemble for one player role. */
export function predictorsFor(playerRole) {
  return PREDICTORS.filter((p) => p.roles.includes(playerRole));
}

export function predictorIdsFor(playerRole) {
  return predictorsFor(playerRole).map((p) => p.id);
}
