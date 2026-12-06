// Challenge: a claim about the over, negotiated before it starts. Pure functions.
//
// The user opens the challenge from their real role:
//   batter  -> a TARGET claim: "I'll score at least N this over"
//   bowler  -> a LIMIT claim:  "You won't score N or more"
// The other player (the AI in solo mode, a friend on the same device otherwise) can accept or
// make ONE counter-offer; the opener then accepts or declines it. Once agreed, the claim decides
// the winner of the played over (the real over is shown alongside, as a comparison only).
//
// Points for the winner: 10 / share, where share is the proportion of real IPL overs (see
// data/ipl-overs.json) whose last `balls` legal balls reached N runs (target claim) or stayed
// below N runs (limit claim). The rarer the claim, the more it is worth, whoever wins.

export const POINTS_BASE = 10;
/** The AI accepts a claim the claimant should win this often or less. */
export const AI_ACCEPT_MAX_SHARE = 0.6;
/** When it counters, the AI aims for the claimant to have about this share (a little jitter is added). */
export const AI_COUNTER_SHARE = 0.45;

export const kindFor = (role) => (role === 'batter' ? 'target' : 'limit');
export const maxClaim = (balls) => 6 * balls;
export const isValidClaim = (n, balls) => Number.isInteger(n) && n >= 1 && n <= maxClaim(balls);

/**
 * Share of real overs where the last `balls` legal balls produced at least N runs (target)
 * or fewer than N runs (limit). Lightly smoothed so it is never exactly 0 or 1.
 * @param {{ overs: number, byBalls: Record<string, number[]> }} hist
 */
export function claimShare(hist, kind, n, balls) {
  const counts = hist.byBalls[String(balls)];
  if (!counts) throw new RangeError(`No histogram for ${balls} balls`);
  let hit = 0;
  counts.forEach((c, runs) => {
    if (kind === 'target' ? runs >= n : runs < n) hit += c;
  });
  return (hit + 0.5) / (hist.overs + 1);
}

export function claimPoints(share) {
  return Math.round(POINTS_BASE / share);
}

/** Everything the claim card shows for an offer. */
export function claimCard(hist, kind, n, balls) {
  const share = claimShare(hist, kind, n, balls);
  return { kind, n, balls, share, points: claimPoints(share) };
}

/** Does the played over meet the claim? Target: runs >= N. Limit: runs < N. */
export function claimMet(kind, n, runs) {
  return kind === 'target' ? runs >= n : runs < n;
}

/**
 * Settle an agreed claim against the played over. The opener is always 'you'; they win if the
 * claim is met, otherwise the opponent does. The winner gets the claim's points.
 */
export function settleClaim({ hist, kind, n, balls, runs }) {
  const met = claimMet(kind, n, runs);
  const { share, points } = claimCard(hist, kind, n, balls);
  return { met, winner: met ? 'you' : 'opponent', share, points };
}

export function addPoints(tally, winner, points) {
  return { ...tally, [winner]: (tally[winner] ?? 0) + points };
}

// ---------- negotiation ----------

/**
 * Stages: drafting (opener picks N) -> proposed (responder to answer) -> accepted,
 * or -> countered (opener to answer) -> accepted | declined.
 * @param {'batter' | 'bowler'} role the opener's real role
 * @param {'ai' | 'friend'} responder who answers
 */
export function createChallenge({ role, balls, responder = 'ai', n = null }) {
  const start = n ?? Math.min(maxClaim(balls), Math.max(1, balls * 2));
  return { role, kind: kindFor(role), balls, responder, stage: 'drafting', n: start, counter: null, final: null };
}

export function challengeReducer(state, action) {
  const valid = (n) => isValidClaim(n, state.balls);
  switch (action.type) {
    case 'draft': // move the stepper
      if (state.stage !== 'drafting' || !valid(action.n)) return state;
      return { ...state, n: action.n };
    case 'propose':
      if (state.stage !== 'drafting') return state;
      return { ...state, stage: 'proposed' };
    case 'accept': // the responder accepts the offer, or the opener accepts the counter
      if (state.stage === 'proposed') return { ...state, stage: 'accepted', final: state.n };
      if (state.stage === 'countered') return { ...state, stage: 'accepted', final: state.counter };
      return state;
    case 'counter': // one counter-offer, from the responder only
      if (state.stage !== 'proposed' || !valid(action.n) || action.n === state.n) return state;
      return { ...state, stage: 'countered', counter: action.n };
    case 'decline': // the opener turns the counter down: no challenge
      if (state.stage !== 'countered') return state;
      return { ...state, stage: 'declined' };
    default:
      return state;
  }
}

/**
 * How the AI answers an offer, from the same probabilities that set the points.
 * A claim the claimant is unlikely to meet is accepted. One they are very likely to meet is
 * countered with a harder claim, aiming for a fair share (AI_COUNTER_SHARE, with a little jitter).
 * @returns {{ action: 'accept' } | { action: 'counter', n: number }}
 */
export function aiResponse({ hist, kind, n, balls, rng = Math.random }) {
  const share = claimShare(hist, kind, n, balls);
  if (share <= AI_ACCEPT_MAX_SHARE) return { action: 'accept' };

  const aim = AI_COUNTER_SHARE - 0.05 + rng() * 0.1;
  // Harder = a higher target, or a lower limit.
  const step = kind === 'target' ? 1 : -1;
  for (let m = n + step; isValidClaim(m, balls); m += step) {
    if (claimShare(hist, kind, m, balls) <= aim) return { action: 'counter', n: m };
  }
  return { action: 'accept' }; // nothing harder is on offer
}
