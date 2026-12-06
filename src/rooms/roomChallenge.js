// Two-player Challenge in a room. A claim goes to one player supporting the other team, who
// accepts or counters once. Then each plays their real role from their own phone: picks are
// committed as hashes and revealed together, so nobody sees the other's pick early. If one
// player drops out, the other device plays the AI's picks for them. Pure.
import { createMatch, playBall } from '../game/duel.js';
import { decide } from '../game/ai.js';
import { isValidClaim, kindFor, settleClaim } from '../match/challenge.js';

/** A fresh proposal. `moment` is the matchup moment; the sender plays `fromRole` (their real role). */
export function createRoomChallenge({ id, from, to, moment, fromRole, n, now = 0 }) {
  const balls = moment.ballsRemaining;
  return {
    id,
    from: from.id,
    to: to.id,
    fromName: from.nickname,
    toName: to.nickname,
    fromTeam: from.team,
    toTeam: to.team,
    moment: JSON.parse(JSON.stringify(moment)),
    balls,
    fromRole,
    kind: kindFor(fromRole),
    stage: 'proposed',
    n,
    counter: null,
    final: null,
    createdAt: now,
  };
}

/**
 * Move a challenge on. Returns the new challenge, or null if this actor may not do that now
 * (so a database transaction can abort).
 *  proposed:  `to` may accept, counter (once) or decline; `from` may cancel.
 *  countered: `from` may accept or decline; `to` may not answer again.
 */
export function applyAction(ch, action, actorId) {
  const valid = (n) => isValidClaim(n, ch.balls);
  if (!ch) return null;
  switch (action.type) {
    case 'accept':
      if (ch.stage === 'proposed' && actorId === ch.to) return { ...ch, stage: 'accepted', final: ch.n };
      if (ch.stage === 'countered' && actorId === ch.from) return { ...ch, stage: 'accepted', final: ch.counter };
      return null;
    case 'counter':
      if (ch.stage === 'proposed' && actorId === ch.to && valid(action.n) && action.n !== ch.n) return { ...ch, stage: 'countered', counter: action.n };
      return null;
    case 'decline':
      if ((ch.stage === 'proposed' && actorId === ch.to) || (ch.stage === 'countered' && actorId === ch.from)) return { ...ch, stage: 'declined' };
      return null;
    case 'cancel':
      if ((ch.stage === 'proposed' || ch.stage === 'countered') && actorId === ch.from) return { ...ch, stage: 'cancelled' };
      return null;
    case 'finish':
      if (ch.stage === 'accepted') return { ...ch, stage: 'done' };
      return null;
    default:
      return null;
  }
}

/** The role this player has in the challenge: the opener keeps theirs, the other has the opposite. */
export function roleIn(ch, playerId) {
  if (playerId === ch.from) return ch.fromRole;
  if (playerId === ch.to) return ch.fromRole === 'batter' ? 'bowler' : 'batter';
  return null;
}

export const otherPlayer = (ch, playerId) => (playerId === ch.from ? ch.to : playerId === ch.to ? ch.from : null);

// ---------- secret picks ----------

/** A small non-cryptographic hash (cyrb53): enough to keep a pick hidden behind a random salt. */
export function hashText(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

export const commitFor = (pick, salt) => hashText(`${pick}:${salt}`);
export const randomSalt = (rng = Math.random) => Array.from({ length: 4 }, () => Math.floor(rng() * 1e9).toString(36)).join('');

/** A reveal counts only if it matches the commit made earlier, or the AI played it. */
export function revealedPick(rec, playerId) {
  const reveal = rec?.reveals?.[playerId];
  if (!reveal || !Number.isInteger(reveal.pick) || reveal.pick < 1 || reveal.pick > 6) return null;
  if (reveal.ai) return reveal.pick;
  return rec?.commits?.[playerId] === commitFor(reveal.pick, reveal.salt) ? reveal.pick : null;
}

/** The duel so far, rebuilt from the shared picks: the same on both phones. */
export function duelState(ch) {
  const fromBats = ch.fromRole === 'batter';
  // canonical sides: 'player' is the opener, 'ai' the responder
  let match = createMatch(fromBats ? 'player' : 'ai', { format: 'over', balls: ch.balls });
  const resolved = [];
  let k = 0;
  while (match.status !== 'complete') {
    const rec = ch.picks?.[k];
    const a = revealedPick(rec, ch.from);
    const b = revealedPick(rec, ch.to);
    if (a === null || b === null) break;
    const out = playBall(match, fromBats ? { batterPick: a, bowlerPick: b } : { batterPick: b, bowlerPick: a });
    match = out.match;
    resolved.push({ k, picks: { [ch.from]: a, [ch.to]: b }, ball: out.ball });
    k += 1;
  }
  return { match, resolved, index: k, complete: match.status === 'complete' };
}

/** Where ball `k` stands for one player: pick | wait-opponent | reveal | wait-reveal | resolved. */
export function ballPhase(ch, k, me) {
  const rec = ch.picks?.[k];
  const opp = otherPlayer(ch, me);
  if (revealedPick(rec, me) !== null && revealedPick(rec, opp) !== null) return 'resolved';
  const mineIn = Boolean(rec?.commits?.[me]) || Boolean(rec?.reveals?.[me]?.ai);
  const theirsIn = Boolean(rec?.commits?.[opp]) || Boolean(rec?.reveals?.[opp]?.ai);
  if (!mineIn) return 'pick';
  if (!theirsIn) return 'wait-opponent';
  return rec?.reveals?.[me] ? 'wait-reveal' : 'reveal';
}

/** The AI's pick for a player who has gone, played from the remaining player's side. */
export function takeoverPick(ch, absentId, model, rng = Math.random) {
  const survivorRole = roleIn(ch, otherPlayer(ch, absentId));
  return decide(model, survivorRole === 'batter' ? 'bat' : 'bowl', rng).pick;
}

/**
 * Settle the agreed claim once the duel is done. The opener wins if the claim is met, else the
 * responder does. Both phones compute this; the winner's id keys the points.
 */
export function settleRoomChallenge(ch, hist, runs) {
  const r = settleClaim({ hist, kind: ch.kind, n: ch.final, balls: ch.balls, runs });
  return { met: r.met, winnerId: r.met ? ch.from : ch.to, share: r.share, points: r.points };
}
