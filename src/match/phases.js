// Match phases and which call opens when. Pure. Overs are numbered from 1.
export const PHASES = [
  { id: 'powerplay', label: 'Powerplay', from: 1, to: 6 },
  { id: 'middle', label: 'Middle overs', from: 7, to: 15 },
  { id: 'death', label: 'Death overs', from: 16, to: 20 },
];

/** The phase an over number (1 to 20) belongs to. */
export function phaseFor(overNumber) {
  return PHASES.find((p) => overNumber <= p.to) ?? PHASES[PHASES.length - 1];
}

/** Milestone Call windows open before these overs: every 3 overs through the middle overs. */
export const MILESTONE_STARTS = [7, 10, 13];

/**
 * Which call opens before the over about to start (`nextOver`, numbered from 1):
 * 'over' (Next Over Call) in the powerplay and death overs, 'milestone' before overs 7, 10 and 13,
 * and null in the other middle overs.
 */
export function windowKind(nextOver) {
  if (MILESTONE_STARTS.includes(nextOver)) return 'milestone';
  return phaseFor(nextOver).id === 'middle' ? null : 'over';
}

/** The phase now in play, from the legal balls bowled in the innings: the over being bowled. */
export function phaseNow(legalBalls) {
  return phaseFor(Math.floor(legalBalls / 6) + 1);
}
