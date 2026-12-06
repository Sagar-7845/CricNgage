import { describe, expect, it } from 'vitest';
import {
  ballsLeft,
  createMatch,
  firstBatterFrom,
  getTarget,
  playBall,
  playPicks,
  playerRole,
  resolveBall,
  toss,
} from './duel.js';

const bat = (match, batterPick, bowlerPick) => playBall(match, { batterPick, bowlerPick }).match;

describe('resolveBall', () => {
  it('scores the batter pick when the numbers differ', () => {
    expect(resolveBall(4, 2)).toEqual({ batterPick: 4, bowlerPick: 2, out: false, runs: 4 });
  });

  it('is out with zero runs when the numbers match', () => {
    expect(resolveBall(3, 3)).toMatchObject({ out: true, runs: 0 });
  });

  it('rejects picks outside 1 to 6', () => {
    expect(() => resolveBall(0, 2)).toThrow(RangeError);
    expect(() => resolveBall(2, 7)).toThrow(RangeError);
    expect(() => resolveBall(2.5, 1)).toThrow(RangeError);
  });
});

describe('innings and match flow', () => {
  it('ends the first innings after six balls and swaps roles', () => {
    let m = createMatch('player');
    for (let i = 0; i < 5; i++) m = bat(m, 1, 2);
    expect(m.current).toBe(0);
    expect(ballsLeft(m.innings[0])).toBe(1);

    const { match, inningsEnded } = playBall(m, { batterPick: 6, bowlerPick: 1 });
    expect(inningsEnded).toBe(true);
    expect(match.current).toBe(1);
    expect(match.innings[0].runs).toBe(11);
    expect(match.innings[1]).toMatchObject({ batter: 'ai', bowler: 'player', runs: 0 });
    expect(getTarget(match)).toBe(12);
  });

  it('ends the first innings on a wicket', () => {
    let m = createMatch('ai');
    m = bat(m, 5, 1);
    m = bat(m, 2, 2);
    expect(m.current).toBe(1);
    expect(m.innings[0]).toMatchObject({ runs: 5, out: true });
    expect(m.innings[0].balls).toHaveLength(2);
    expect(getTarget(m)).toBe(6);
  });

  it('has no target during the first innings', () => {
    expect(getTarget(createMatch('player'))).toBeNull();
  });

  it('ends the chase as soon as the target is reached', () => {
    let m = createMatch('player');
    m = bat(m, 4, 4); // out for 0, target 1
    const { match, inningsEnded } = playBall(m, { batterPick: 1, bowlerPick: 2 });
    expect(inningsEnded).toBe(true);
    expect(match.status).toBe('complete');
    expect(match.result).toEqual({ winner: 'ai', tie: false, margin: { kind: 'balls', value: 5 } });
  });

  it('declares the defending side the winner by runs', () => {
    let m = createMatch('player');
    m = bat(m, 6, 1);
    m = bat(m, 3, 3); // player 6, target 7
    m = bat(m, 2, 1);
    m = bat(m, 5, 5); // ai out for 2
    expect(m.result).toEqual({ winner: 'player', tie: false, margin: { kind: 'runs', value: 4 } });
  });

  it('declares a tie when the chase finishes level', () => {
    let m = createMatch('ai');
    m = bat(m, 3, 1);
    m = bat(m, 1, 1); // ai 3
    m = bat(m, 3, 2);
    m = bat(m, 4, 4); // player 3, out
    expect(m.result).toEqual({ winner: null, tie: true, margin: null });
  });

  it('refuses balls after the match is complete', () => {
    let m = createMatch('ai');
    m = bat(m, 1, 1);
    m = bat(m, 2, 1);
    expect(m.status).toBe('complete');
    expect(() => bat(m, 1, 2)).toThrow();
  });

  it('does not mutate the previous match', () => {
    const m = createMatch('player');
    const snapshot = JSON.stringify(m);
    bat(m, 2, 3);
    expect(JSON.stringify(m)).toBe(snapshot);
  });
});

describe('playPicks and roles', () => {
  it('maps player and AI picks to batter and bowler', () => {
    const m = createMatch('ai');
    expect(playerRole(m)).toBe('bowl');
    const { ball } = playPicks(m, 2, 5); // player bowls 2, ai bats 5
    expect(ball).toMatchObject({ batterPick: 5, bowlerPick: 2, runs: 5 });
  });
});

describe('toss', () => {
  it('reports whether the call was right', () => {
    expect(toss('heads', () => 0.1)).toEqual({ landed: 'heads', playerWon: true });
    expect(toss('heads', () => 0.9)).toEqual({ landed: 'tails', playerWon: false });
  });

  it('works out who bats first', () => {
    expect(firstBatterFrom('player', 'bat')).toBe('player');
    expect(firstBatterFrom('player', 'bowl')).toBe('ai');
    expect(firstBatterFrom('ai', 'bowl')).toBe('player');
  });
});

describe("the 'over' format", () => {
  it('is a single innings of the given length with no swap or chase', () => {
    let m = createMatch('player', { format: 'over', balls: 3 });
    expect(m.innings).toHaveLength(1);
    expect(m.innings[0].maxBalls).toBe(3);
    m = playBall(m, { batterPick: 4, bowlerPick: 1 }).match;
    m = playBall(m, { batterPick: 2, bowlerPick: 5 }).match;
    expect(m.status).toBe('in-progress');
    expect(ballsLeft(m.innings[0])).toBe(1);
    const { match, inningsEnded } = playBall(m, { batterPick: 6, bowlerPick: 1 });
    expect(inningsEnded).toBe(true);
    expect(match).toMatchObject({ status: 'complete', result: null, current: 0 });
    expect(match.innings).toHaveLength(1);
    expect(match.innings[0].runs).toBe(12);
  });

  it('ends on a wicket', () => {
    let m = createMatch('ai', { format: 'over', balls: 5 });
    m = playBall(m, { batterPick: 3, bowlerPick: 1 }).match;
    const { match } = playBall(m, { batterPick: 2, bowlerPick: 2 });
    expect(match.status).toBe('complete');
    expect(match.innings[0]).toMatchObject({ runs: 3, out: true });
    expect(() => playBall(match, { batterPick: 1, bowlerPick: 2 })).toThrow();
  });

  it('validates its options and leaves the default duel unchanged', () => {
    expect(() => createMatch('player', { format: 'over', balls: 0 })).toThrow(RangeError);
    expect(() => createMatch('player', { format: 'over', balls: 7 })).toThrow(RangeError);
    expect(() => createMatch('player', { format: 'nope' })).toThrow();
    const duel = createMatch('player');
    expect(duel).toMatchObject({ format: 'duel' });
    expect(duel.innings[0].maxBalls).toBe(6);
  });
});
