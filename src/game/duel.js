// Hand cricket rules for a six-ball, one-wicket duel.
// Pure functions only: no React, no DOM. Randomness is injected via `rng`.

export const BALLS_PER_INNINGS = 6;
export const PICKS = [1, 2, 3, 4, 5, 6];

/** @typedef {'player' | 'ai'} Side */

export const otherSide = (side) => (side === 'player' ? 'ai' : 'player');

export function isValidPick(n) {
  return Number.isInteger(n) && n >= 1 && n <= 6;
}

export function randomPick(rng = Math.random) {
  return 1 + Math.floor(rng() * 6);
}

/** Resolve one ball. Same number means out, otherwise the batter scores their number. */
export function resolveBall(batterPick, bowlerPick) {
  if (!isValidPick(batterPick) || !isValidPick(bowlerPick)) {
    throw new RangeError(`Picks must be integers 1 to 6, got ${batterPick} and ${bowlerPick}`);
  }
  const out = batterPick === bowlerPick;
  return { batterPick, bowlerPick, out, runs: out ? 0 : batterPick };
}

function newInnings(batter, maxBalls = BALLS_PER_INNINGS) {
  return { batter, bowler: otherSide(batter), balls: [], runs: 0, out: false, maxBalls };
}

/**
 * Start a match.
 *  - format 'duel' (default): two innings of six balls, then the roles swap and the second
 *    batter chases (the Friendly duel).
 *  - format 'over': a single innings of `balls` balls (1 to 6), no swap and no chase. It ends
 *    on a wicket or when the balls run out, and the match completes with `result: null`: the
 *    verdict is settled against a real over elsewhere (match/over.js).
 *
 * @param {Side} firstBatter
 * @param {{ format?: 'duel' | 'over', balls?: number }} [options]
 */
export function createMatch(firstBatter, { format = 'duel', balls = BALLS_PER_INNINGS } = {}) {
  if (firstBatter !== 'player' && firstBatter !== 'ai') {
    throw new Error(`firstBatter must be 'player' or 'ai', got ${firstBatter}`);
  }
  if (format !== 'duel' && format !== 'over') throw new Error(`Unknown format ${format}`);
  if (!Number.isInteger(balls) || balls < 1 || balls > BALLS_PER_INNINGS) {
    throw new RangeError(`balls must be 1 to ${BALLS_PER_INNINGS}, got ${balls}`);
  }
  const maxBalls = format === 'over' ? balls : BALLS_PER_INNINGS;
  return { format, innings: [newInnings(firstBatter, maxBalls)], current: 0, status: 'in-progress', result: null };
}

export function currentInnings(match) {
  return match.innings[match.current];
}

/** Runs needed to win in the second innings, or null during the first innings. */
export function getTarget(match) {
  return match.current === 1 ? match.innings[0].runs + 1 : null;
}

export function ballsLeft(innings) {
  return (innings.maxBalls ?? BALLS_PER_INNINGS) - innings.balls.length;
}

export function isInningsComplete(innings, target = null) {
  return (
    innings.out ||
    innings.balls.length >= (innings.maxBalls ?? BALLS_PER_INNINGS) ||
    (target !== null && innings.runs >= target)
  );
}

/**
 * Winner and margin once both innings are done.
 * margin.kind is 'runs' (defended) or 'balls' (chased, balls to spare).
 */
export function computeResult(first, second) {
  const target = first.runs + 1;
  if (second.runs >= target) {
    return { winner: second.batter, tie: false, margin: { kind: 'balls', value: ballsLeft(second) } };
  }
  if (second.runs === first.runs) {
    return { winner: null, tie: true, margin: null };
  }
  return { winner: first.batter, tie: false, margin: { kind: 'runs', value: first.runs - second.runs } };
}

/**
 * Bowl one ball. Returns the new match, the resolved ball, and whether the innings ended.
 * Swaps roles after the first innings and completes the match after the second.
 */
export function playBall(match, { batterPick, bowlerPick }) {
  if (match.status === 'complete') throw new Error('Match is already complete');

  const innings = currentInnings(match);
  const ball = resolveBall(batterPick, bowlerPick);
  const updated = {
    ...innings,
    balls: [...innings.balls, ball],
    runs: innings.runs + ball.runs,
    out: ball.out,
  };
  const allInnings = match.innings.map((inn, i) => (i === match.current ? updated : inn));
  const inningsEnded = isInningsComplete(updated, getTarget(match));

  let next = { ...match, innings: allInnings };
  if (inningsEnded) {
    if (match.format === 'over') {
      next = { ...next, status: 'complete' };
    } else if (match.current === 0) {
      next = { ...next, innings: [...allInnings, newInnings(updated.bowler)], current: 1 };
    } else {
      next = { ...next, status: 'complete', result: computeResult(allInnings[0], allInnings[1]) };
    }
  }
  return { match: next, ball, inningsEnded };
}

/** Convenience: play a ball from the player's and AI's picks, whichever side is batting. */
export function playPicks(match, playerPick, aiPick) {
  const { batter } = currentInnings(match);
  return playBall(
    match,
    batter === 'player'
      ? { batterPick: playerPick, bowlerPick: aiPick }
      : { batterPick: aiPick, bowlerPick: playerPick },
  );
}

/** The player's role this innings: 'bat' or 'bowl'. */
export function playerRole(match) {
  return currentInnings(match).batter === 'player' ? 'bat' : 'bowl';
}

/** Flip a coin for the toss. */
export function toss(call, rng = Math.random) {
  const landed = rng() < 0.5 ? 'heads' : 'tails';
  return { landed, playerWon: landed === call };
}

/** What the AI elects when it wins the toss. */
export function aiTossChoice(rng = Math.random) {
  return rng() < 0.5 ? 'bat' : 'bowl';
}

/** Who bats first given the toss winner and their choice. */
export function firstBatterFrom(tossWinner, choice) {
  return choice === 'bat' ? tossWinner : otherSide(tossWinner);
}
