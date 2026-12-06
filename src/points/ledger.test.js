import { describe, expect, it } from 'vitest';
import { FEATURES, breakdownFor, createLedger, entriesOf, fromRoomScores, leaderboard, record, toRoomScore, totalFor } from './ledger.js';
import { aggregate } from '../rooms/scores.js';
import { settleToss } from '../match/toss.js';
import tossData from '../data/ipl-toss.json';

const add = (l, o, opts) => record(l, { playerId: 'p1', ball: '3.2', reason: 'test', ...o }, opts);

describe('points ledger', () => {
  it('records entries with player, feature, points, ball and reason', () => {
    const l = add(createLedger(), { feature: 'call', ref: '1-0', points: 20, reason: 'Over 2 calls' });
    expect(entriesOf(l)).toEqual([{ id: 'call-1-0-p1', playerId: 'p1', feature: 'call', points: 20, ball: '3.2', reason: 'Over 2 calls', at: 0 }]);
  });
  it('recording the same award twice changes nothing', () => {
    let l = add(createLedger(), { feature: 'toss', ref: 'winner', points: 20 });
    l = add(l, { feature: 'toss', ref: 'winner', points: 20 });
    expect(totalFor(entriesOf(l), 'p1')).toBe(20);
  });
  it('a running total (Star Picks) is replaced, not added', () => {
    let l = add(createLedger(), { feature: 'star', ref: 'total', points: 10 }, { replace: true });
    l = add(l, { feature: 'star', ref: 'total', points: 34 }, { replace: true });
    expect(totalFor(entriesOf(l), 'p1')).toBe(34);
    l = add(l, { feature: 'star', ref: 'total', points: 0 }, { replace: true });
    expect(totalFor(entriesOf(l), 'p1')).toBe(0);
  });
  it('ignores empty awards and never goes negative', () => {
    expect(entriesOf(add(createLedger(), { feature: 'over', ref: 'x', points: 0 }))).toEqual([]);
    expect(entriesOf(add(createLedger(), { feature: 'over', ref: 'x', points: -5 }))).toEqual([]);
  });
  it('the total is the sum of every feature, and the breakdown agrees', () => {
    let l = createLedger();
    l = add(l, { feature: 'toss', ref: 'winner', points: 20 });
    l = add(l, { feature: 'toss', ref: 'decision', points: 15 });
    l = add(l, { feature: 'call', ref: '1-0', points: 33 });
    l = add(l, { feature: 'milestone', ref: 'm', points: 11 });
    l = add(l, { feature: 'over', ref: 'o', points: 10 });
    l = add(l, { feature: 'challenge', ref: 'c', points: 7 });
    l = add(l, { feature: 'star', ref: 'total', points: 42 }, { replace: true });
    const e = entriesOf(l);
    const rows = breakdownFor(e, 'p1');
    expect(totalFor(e, 'p1')).toBe(20 + 15 + 33 + 11 + 10 + 7 + 42);
    expect(rows.reduce((a, r) => a + r.points, 0)).toBe(totalFor(e, 'p1'));
    expect(rows.find((r) => r.feature === 'toss').points).toBe(35);
    expect(rows.map((r) => r.feature)).toEqual(['toss', 'star', 'call', 'milestone', 'over', 'challenge']);
  });
  it("lists DRS Call and Captain's Call only once they earn points", () => {
    expect(FEATURES.filter((f) => f.onlyWhenEarned).map((f) => f.id)).toEqual(['drs', 'captain']);
    expect(breakdownFor([], 'p1').map((r) => r.feature)).not.toContain('drs');
    const e = entriesOf(add(add(createLedger(), { feature: 'drs', ref: 'r1', points: 12 }), { feature: 'captain', ref: 'c1', points: 7 }));
    expect(breakdownFor(e, 'p1').find((r) => r.feature === 'drs').points).toBe(12);
    expect(breakdownFor(e, 'p1').find((r) => r.feature === 'captain').points).toBe(7);
  });
});

describe('Toss Call points reach the total and the leaderboard', () => {
  const real = { winner: 'Mumbai Indians', decision: 'field' };
  const settled = settleToss({ winner: 'Mumbai Indians', decision: 'field' }, real, tossData);
  const toLedger = (playerId) => settled.verdicts.reduce((l, v) => record(l, { playerId, feature: 'toss', ref: v.category, points: v.points, reason: 'Toss Call', ball: '' }), createLedger());

  it('solo: the personal total includes the toss', () => {
    const e = entriesOf(toLedger('you'));
    expect(settled.points).toBeGreaterThan(0);
    expect(totalFor(e, 'you')).toBe(settled.points);
    expect(breakdownFor(e, 'you').find((r) => r.feature === 'toss').points).toBe(settled.points);
  });
  it('in a room: it reaches the leaderboard, its breakdown and the team total', () => {
    const scores = { a: Object.fromEntries(entriesOf(toLedger('a')).map((e) => [e.id, toRoomScore(e)])), b: {} };
    const members = [
      { id: 'a', nickname: 'Asha', team: 'Mumbai Indians', online: true },
      { id: 'b', nickname: 'Bo', team: 'Chennai Super Kings', online: true },
    ];
    const { ranking, teams } = aggregate(scores, members, ['Chennai Super Kings', 'Mumbai Indians']);
    expect(ranking[0]).toMatchObject({ id: 'a', total: settled.points, rank: 1 });
    expect(ranking[0].bySource.toss).toBe(settled.points);
    expect(ranking[1]).toMatchObject({ id: 'b', total: 0 });
    expect(teams.find((t) => t.team === 'Mumbai Indians').total).toBe(settled.points);
  });
  it('the room database round-trips every entry, including the ball', () => {
    const e = entriesOf(add(createLedger(), { feature: 'toss', ref: 'winner', points: 20, ball: '', reason: 'Toss Call' }))[0];
    const [back] = fromRoomScores({ p1: { [e.id]: toRoomScore(e) } });
    expect(back).toEqual(e);
  });
  it('leaderboard ranks ties alike and keeps people who left', () => {
    const entries = [
      { id: 'x', playerId: 'gone', feature: 'call', points: 5, ball: '', reason: '', at: 0 },
      { id: 'y', playerId: 'here', feature: 'over', points: 5, ball: '', reason: '', at: 0 },
    ];
    const { ranking } = leaderboard(entries, [{ id: 'here', nickname: 'Here', team: null, online: true }]);
    expect(ranking.map((r) => r.rank)).toEqual([1, 1]);
    expect(ranking.map((r) => r.id).sort()).toEqual(['gone', 'here']);
  });
});
