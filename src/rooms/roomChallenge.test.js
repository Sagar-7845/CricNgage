import { describe, expect, it } from 'vitest';
import hist from '../data/ipl-overs.json';
import { createModel } from '../game/ai.js';
import {
  applyAction, ballPhase, commitFor, createRoomChallenge, duelState, hashText, otherPlayer, randomSalt, revealedPick, roleIn, settleRoomChallenge, takeoverPick,
} from './roomChallenge.js';

const ann = { id: 'a', nickname: 'Ann', team: 'Chennai Super Kings' };
const bo = { id: 'b', nickname: 'Bo', team: 'Mumbai Indians' };
const moment = { id: 'matchup-7', seq: 7, innings: 1, over: 3, ballsRemaining: 3, batter: 'S Samson', bowler: 'JJ Bumrah', battingTeam: ann.team, bowlingTeam: bo.team };
const fresh = (over = {}) => createRoomChallenge({ id: 'c1', from: ann, to: bo, moment, fromRole: 'batter', n: 6, ...over });

describe('negotiation between two players', () => {
  it('starts as a proposal with the opener in their real role', () => {
    const ch = fresh();
    expect(ch).toMatchObject({ stage: 'proposed', kind: 'target', n: 6, balls: 3, from: 'a', to: 'b' });
    expect(roleIn(ch, 'a')).toBe('batter');
    expect(roleIn(ch, 'b')).toBe('bowler');
    expect(roleIn(ch, 'zzz')).toBeNull();
    expect(otherPlayer(ch, 'a')).toBe('b');
  });
  it('a bowler opener makes a limit claim and the other player bats', () => {
    const ch = fresh({ fromRole: 'bowler' });
    expect(ch.kind).toBe('limit');
    expect(roleIn(ch, 'b')).toBe('batter');
  });
  it('only the receiver can accept the offer, and it becomes the final claim', () => {
    const ch = fresh();
    expect(applyAction(ch, { type: 'accept' }, 'a')).toBeNull();
    expect(applyAction(ch, { type: 'accept' }, 'x')).toBeNull();
    expect(applyAction(ch, { type: 'accept' }, 'b')).toMatchObject({ stage: 'accepted', final: 6 });
  });
  it('allows exactly one counter, then only the opener answers it', () => {
    const ch = fresh();
    const countered = applyAction(ch, { type: 'counter', n: 9 }, 'b');
    expect(countered).toMatchObject({ stage: 'countered', counter: 9 });
    expect(applyAction(countered, { type: 'counter', n: 10 }, 'b')).toBeNull();
    expect(applyAction(countered, { type: 'accept' }, 'b')).toBeNull();
    expect(applyAction(countered, { type: 'accept' }, 'a')).toMatchObject({ stage: 'accepted', final: 9 });
    expect(applyAction(countered, { type: 'decline' }, 'a')).toMatchObject({ stage: 'declined' });
  });
  it('rejects invalid or identical counters and answers from the wrong person', () => {
    const ch = fresh();
    expect(applyAction(ch, { type: 'counter', n: 6 }, 'b')).toBeNull();
    expect(applyAction(ch, { type: 'counter', n: 99 }, 'b')).toBeNull();
    expect(applyAction(ch, { type: 'counter', n: 9 }, 'a')).toBeNull();
  });
  it('lets the receiver decline and the opener cancel, but not after it is accepted', () => {
    const ch = fresh();
    expect(applyAction(ch, { type: 'decline' }, 'b').stage).toBe('declined');
    expect(applyAction(ch, { type: 'cancel' }, 'a').stage).toBe('cancelled');
    const done = applyAction(ch, { type: 'accept' }, 'b');
    expect(applyAction(done, { type: 'cancel' }, 'a')).toBeNull();
  });
});

describe('secret picks', () => {
  it('hashes the same input the same way and different inputs differently', () => {
    expect(hashText('x')).toBe(hashText('x'));
    expect(hashText('x')).not.toBe(hashText('y'));
    expect(commitFor(4, 'salt')).not.toBe(commitFor(5, 'salt'));
    expect(commitFor(4, 'salt1')).not.toBe(commitFor(4, 'salt2'));
    expect(randomSalt().length).toBeGreaterThan(8);
  });
  it('a pick counts only when its reveal matches the earlier commit', () => {
    const rec = { commits: { a: commitFor(4, 's') }, reveals: { a: { pick: 4, salt: 's' } } };
    expect(revealedPick(rec, 'a')).toBe(4);
    expect(revealedPick({ ...rec, reveals: { a: { pick: 5, salt: 's' } } }, 'a')).toBeNull(); // changed after seeing theirs
    expect(revealedPick({ ...rec, reveals: { a: { pick: 4, salt: 'other' } } }, 'a')).toBeNull();
    expect(revealedPick({ commits: {}, reveals: { a: { pick: 4, salt: 's' } } }, 'a')).toBeNull();
    expect(revealedPick({ reveals: { a: { pick: 9, salt: 's' } } }, 'a')).toBeNull();
  });
  it('an AI takeover pick needs no commit', () => {
    expect(revealedPick({ reveals: { b: { pick: 3, ai: true } } }, 'b')).toBe(3);
  });
});

const put = (picks, k, id, pick, salt = 's') => {
  picks[k] = picks[k] ?? { commits: {}, reveals: {} };
  picks[k].commits[id] = commitFor(pick, salt);
  picks[k].reveals[id] = { pick, salt };
};

describe('revealing together and the duel', () => {
  it('nothing resolves until both picks are revealed', () => {
    const ch = { ...fresh(), stage: 'accepted', picks: {} };
    put(ch.picks, 0, 'a', 4);
    const s = duelState(ch);
    expect(s.resolved).toHaveLength(0);
    expect(s.index).toBe(0);
  });
  it('plays the same duel on both phones from the shared picks', () => {
    const ch = { ...fresh(), stage: 'accepted', picks: {} }; // Ann bats, Bo bowls, 3 balls
    put(ch.picks, 0, 'a', 4); put(ch.picks, 0, 'b', 2); // 4 runs
    put(ch.picks, 1, 'a', 6); put(ch.picks, 1, 'b', 6); // out
    const s = duelState(ch);
    expect(s.resolved.map((r) => [r.ball.runs, r.ball.out])).toEqual([[4, false], [0, true]]);
    expect(s.complete).toBe(true); // an out ends the innings
    expect(s.match.innings[0].runs).toBe(4);
    expect(duelState(JSON.parse(JSON.stringify(ch)))).toEqual(s);
  });
  it('the bowler opener bowls first: roles follow reality', () => {
    const ch = { ...fresh({ fromRole: 'bowler' }), stage: 'accepted', picks: {} }; // Bo (to) bats
    put(ch.picks, 0, 'a', 3); put(ch.picks, 0, 'b', 5);
    expect(duelState(ch).resolved[0].ball).toMatchObject({ batterPick: 5, bowlerPick: 3, runs: 5, out: false });
  });
  it('finishes after the real over length with no wicket', () => {
    const ch = { ...fresh(), stage: 'accepted', picks: {} };
    for (let k = 0; k < 3; k++) { put(ch.picks, k, 'a', 2); put(ch.picks, k, 'b', 3); }
    const s = duelState(ch);
    expect(s.complete).toBe(true);
    expect(s.match.innings[0]).toMatchObject({ runs: 6, out: false });
  });
  it('ignores a forged reveal', () => {
    const ch = { ...fresh(), stage: 'accepted', picks: {} };
    put(ch.picks, 0, 'a', 4);
    ch.picks[0].commits.b = commitFor(2, 'x');
    ch.picks[0].reveals.b = { pick: 6, salt: 'x' }; // not what was committed
    expect(duelState(ch).resolved).toHaveLength(0);
  });
  it('reports where each player is in a ball', () => {
    const ch = { ...fresh(), stage: 'accepted', picks: {} };
    expect(ballPhase(ch, 0, 'a')).toBe('pick');
    ch.picks[0] = { commits: { a: commitFor(4, 's') }, reveals: {} };
    expect(ballPhase(ch, 0, 'a')).toBe('wait-opponent');
    expect(ballPhase(ch, 0, 'b')).toBe('pick');
    ch.picks[0].commits.b = commitFor(2, 's');
    expect(ballPhase(ch, 0, 'a')).toBe('reveal');
    ch.picks[0].reveals.a = { pick: 4, salt: 's' };
    expect(ballPhase(ch, 0, 'a')).toBe('wait-reveal');
    ch.picks[0].reveals.b = { pick: 2, salt: 's' };
    expect(ballPhase(ch, 0, 'a')).toBe('resolved');
  });
});

describe('disconnect and settlement', () => {
  it('the AI plays the missing side with a valid pick', () => {
    const ch = { ...fresh(), stage: 'accepted' };
    for (let i = 0; i < 20; i++) {
      const pick = takeoverPick(ch, 'b', createModel());
      expect(pick).toBeGreaterThanOrEqual(1);
      expect(pick).toBeLessThanOrEqual(6);
    }
  });
  it('a takeover reveal lets the duel carry on', () => {
    const ch = { ...fresh(), stage: 'accepted', picks: {} };
    put(ch.picks, 0, 'a', 4);
    ch.picks[0].reveals.b = { pick: 2, ai: true };
    expect(duelState(ch).resolved[0].ball.runs).toBe(4);
  });
  it('the opener wins when the claim is met, otherwise the other player', () => {
    const ch = { ...fresh(), stage: 'accepted', final: 6 };
    const met = settleRoomChallenge(ch, hist, 8);
    const missed = settleRoomChallenge(ch, hist, 3);
    expect(met).toMatchObject({ met: true, winnerId: 'a' });
    expect(missed).toMatchObject({ met: false, winnerId: 'b' });
    expect(met.points).toBe(missed.points);
    expect(met.points).toBeGreaterThan(0);
  });
  it('a limit claim is met by staying below it', () => {
    const ch = { ...fresh({ fromRole: 'bowler' }), final: 5 };
    expect(settleRoomChallenge(ch, hist, 4).winnerId).toBe('a');
    expect(settleRoomChallenge(ch, hist, 5).winnerId).toBe('b');
  });
});
