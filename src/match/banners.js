// Broadcast moments: a six, four, wicket, fifty or hundred on the newest ball. Pure, and computed
// only from the balls already shown, so it works on a live feed. A jump in the replay (more than
// one new ball) gives nothing, so skipping through the match does not fire a pile of banners.
import { isWicketKind } from './cricsheet.js';
import { shortName } from './cricsheet.js';

/** Runs the batter had made in the innings before this ball, and after it. */
function batterRuns(events, ball) {
  let before = 0;
  for (const e of events) {
    if (e === ball) break;
    if (e.type === 'ball' && e.innings === ball.innings && e.batter === ball.batter) before += e.runs.batter;
  }
  return { before, after: before + ball.runs.batter };
}

/**
 * @param prevCount events seen before   @param events the log now
 * @returns {{ key, kind: 'wicket'|'hundred'|'fifty'|'six'|'four', text, player, team, trail }|null}
 *   `trail` is the last balls of the over as short strings, for the ball trail.
 */
export function bannerForBall(prevCount, events) {
  if (events.length !== prevCount + 1 || prevCount < 0) return null;
  const e = events[events.length - 1];
  if (e.type !== 'ball') return null;
  const start = events.slice(0, -1).reverse().find((x) => x.type === 'innings-start' && x.innings === e.innings);
  const trail = events
    .filter((x) => x.type === 'ball' && x.innings === e.innings && x.over === e.over)
    .slice(-6)
    .map((x) => (x.wickets.some((w) => isWicketKind(w.kind)) ? 'W' : String(x.runs.total)));
  const out = e.wickets.find((w) => isWicketKind(w.kind));
  if (out) return { key: e.seq, kind: 'wicket', text: 'WICKET!', player: out.playerOut, team: start?.battingTeam ?? null, trail };
  const { before, after } = batterRuns(events, e);
  const batting = start?.battingTeam ?? null;
  if (before < 100 && after >= 100) return { key: e.seq, kind: 'hundred', text: `HUNDRED: ${shortName(e.batter)}`, player: e.batter, team: batting, trail };
  if (before < 50 && after >= 50) return { key: e.seq, kind: 'fifty', text: `FIFTY: ${shortName(e.batter)}`, player: e.batter, team: batting, trail };
  if (e.runs.batter === 6) return { key: e.seq, kind: 'six', text: 'SIX!', player: e.batter, team: batting, trail };
  if (e.runs.batter === 4) return { key: e.seq, kind: 'four', text: 'FOUR!', player: e.batter, team: batting, trail };
  return null;
}
