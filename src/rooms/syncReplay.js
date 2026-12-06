// The shared replay clock. The host writes { position, speed, playing, at } to the room (at is
// the server time of that write); every client works out the same ball from it. Pure.

export const BALL_MS_AT_1X = 40000;
export const SPEEDS = [1, 10, 30];

/** One replay step: the next event, plus any non-ball markers that follow it. */
export function stepFrom(source, position) {
  if (position >= source.length) return position;
  let p = position + 1;
  while (p < source.length && source[p].type !== 'ball') p += 1;
  return p;
}

/** Where the first press of Play lands: the innings opening shows at once. */
export function startPosition(source) {
  let p = 0;
  while (p < source.length && source[p].type !== 'ball') p += 1;
  return p;
}

export const ballMs = (speed) => BALL_MS_AT_1X / speed;

export function initialReplay() {
  return { position: 0, speed: 1, playing: false, at: 0 };
}

/** The position everyone should be showing at server time `serverNow`. */
export function positionAt(source, state, serverNow) {
  if (!state.playing) return state.position;
  const per = ballMs(state.speed);
  let steps = Math.floor(Math.max(0, serverNow - state.at) / per);
  let p = state.position;
  while (steps > 0 && p < source.length) {
    p = stepFrom(source, p);
    steps -= 1;
  }
  return p;
}

/** Server time of the next step, or null when paused or finished. */
export function nextStepAt(source, state, serverNow) {
  if (!state.playing || positionAt(source, state, serverNow) >= source.length) return null;
  const per = ballMs(state.speed);
  const done = Math.floor(Math.max(0, serverNow - state.at) / per);
  return state.at + (done + 1) * per;
}

/** Server time at which `target` was (or will be) reached, or null if it never is. */
export function reachedAt(source, state, target) {
  if (target <= state.position) return state.at;
  if (!state.playing) return null;
  let p = state.position;
  let steps = 0;
  while (p < target && p < source.length) {
    p = stepFrom(source, p);
    steps += 1;
  }
  return p >= target ? state.at + steps * ballMs(state.speed) : null;
}

/**
 * The host's controls as new replay states. `serverNow` is the (estimated) server time of the
 * write; the real server timestamp replaces `at` when it lands.
 */
export function controlReplay(source, state, action, serverNow) {
  const here = positionAt(source, state, serverNow);
  switch (action.type) {
    case 'play':
      if (state.playing || here >= source.length) return state;
      return { position: here === 0 ? startPosition(source) : here, speed: state.speed, playing: true, at: serverNow };
    case 'pause':
      if (!state.playing) return state;
      return { position: here, speed: state.speed, playing: false, at: serverNow };
    case 'speed':
      if (!SPEEDS.includes(action.speed) || action.speed === state.speed) return state;
      return { position: here, speed: action.speed, playing: state.playing, at: serverNow };
    default:
      return state;
  }
}
