// The duel's ball-by-ball state machine as a pure reducer:
//   ready -> countdown (3, 2, 1) -> reveal -> countdown ... until the match is complete.
// Side effects (timers, randomness) live outside: the UI dispatches 'tick' once a second
// and builds 'start-ball' actions with `startBallAction`, which takes an injectable rng.

import { createMatch, currentInnings, isValidPick, playPicks, playerRole, randomPick } from './duel.js';
import { createModel, decide, learn, noteAiPick } from './ai.js';

export const COUNTDOWN_SECONDS = 3;

/** `format` and `balls` are passed to createMatch ('over' plays a single innings of 1 to 6 balls). */
export function createDuel({ firstBatter, model = createModel(), format, balls }) {
  return {
    match: createMatch(firstBatter, { format, balls }),
    model,
    phase: 'ready',
    count: COUNTDOWN_SECONDS,
    playerPick: null,
    aiPlan: null,
    fallbackPick: null,
    lastBall: null,
    reads: [],
  };
}

/** Build the action that starts a ball. The AI commits to its number before the player picks. */
export function startBallAction(state, rng = Math.random, options) {
  return {
    type: 'start-ball',
    aiPlan: decide(state.model, playerRole(state.match), rng, options),
    fallbackPick: randomPick(rng),
  };
}

export function canStartBall(state) {
  return (state.phase === 'ready' || state.phase === 'reveal') && state.match.status !== 'complete';
}

function resolve(state) {
  const timedOut = state.playerPick === null;
  const playerPick = timedOut ? state.fallbackPick : state.playerPick;
  const aiPick = state.aiPlan.pick;
  const inningsIndex = state.match.current;
  const role = playerRole(state.match);
  const batter = currentInnings(state.match).batter;

  const { match, ball, inningsEnded } = playPicks(state.match, playerPick, aiPick);

  const read = timedOut
    ? null
    : {
        prediction: state.aiPlan.prediction,
        confidence: state.aiPlan.confidence,
        actual: playerPick,
        correct: state.aiPlan.prediction === playerPick,
        playerRole: role,
      };

  return {
    ...state,
    match,
    model: timedOut
      ? noteAiPick(state.model, role, aiPick)
      : learn(state.model, role, playerPick, aiPick),
    phase: 'reveal',
    count: 0,
    lastBall: {
      ...ball,
      batter,
      playerPick,
      aiPick,
      playerRole: role,
      timedOut,
      inningsIndex,
      inningsEnded,
      prediction: state.aiPlan.prediction,
      confidence: state.aiPlan.confidence,
      brain: state.aiPlan.brain ?? null,
      read,
    },
    reads: read ? [...state.reads, read] : state.reads,
  };
}

export function duelReducer(state, action) {
  switch (action.type) {
    case 'start-ball':
      if (!canStartBall(state)) return state;
      return {
        ...state,
        phase: 'countdown',
        count: COUNTDOWN_SECONDS,
        playerPick: null,
        aiPlan: action.aiPlan,
        fallbackPick: action.fallbackPick,
      };

    case 'pick':
      if (state.phase !== 'countdown' || !isValidPick(action.pick)) return state;
      return { ...state, playerPick: action.pick };

    case 'tick':
      if (state.phase !== 'countdown') return state;
      if (state.count > 1) return { ...state, count: state.count - 1 };
      return resolve(state);

    default:
      return state;
  }
}
