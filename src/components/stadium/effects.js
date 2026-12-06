// Which backdrop effect a new ball should trigger. Pure and computed from the events already shown.
// A jump in the replay (more than one new ball, or going back) triggers nothing.

import { isWicketKind } from '../../match/cricsheet.js';

/**
 * @param prevCount events seen last render   @param events the log now
 * @returns {{ kind: 'six'|'wicket', key: number } | null}
 */
export function effectForNewBall(prevCount, events) {
  if (events.length !== prevCount + 1 || prevCount < 0) return null;
  const e = events[events.length - 1];
  if (e.type !== 'ball') return null;
  if (e.wickets.some((w) => isWicketKind(w.kind))) return { kind: 'wicket', key: e.seq };
  if (e.runs.batter === 6) return { kind: 'six', key: e.seq };
  return null;
}

/** How many towers should be lit: 0 before the match, switching on one by one after it starts. */
export const towersLit = (started, step) => (started ? Math.min(4, step) : 0);
