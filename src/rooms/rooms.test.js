import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, codeFromPath, generateCode, normalizeCode, shareLink, whatsappLink } from './code.js';
import { cleanNickname, loadIdentity, NICKNAME_MAX } from './identity.js';
import { groupByTeam, memberList, pickHost, shouldClaimHost } from './members.js';
import { BALL_MS_AT_1X, controlReplay, initialReplay, nextStepAt, positionAt, reachedAt, startPosition, stepFrom } from './syncReplay.js';
import { aggregate, awardKey, overPoints, topThree } from './scores.js';

// A tiny match: opening marker, two balls, a marker pair, one more ball, end.
const src = [
  { type: 'innings-start' },
  { type: 'ball', seq: 1 },
  { type: 'ball', seq: 2 },
  { type: 'innings-end' },
  { type: 'ball', seq: 4 },
  { type: 'match-end' },
];

describe('room codes', () => {
  it('generates 6 unambiguous characters', () => {
    for (let i = 0; i < 50; i++) {
      const c = generateCode();
      expect(c).toHaveLength(6);
      expect([...c].every((ch) => CODE_ALPHABET.includes(ch))).toBe(true);
    }
    expect(CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });
  it('is deterministic with an injected rng', () => {
    expect(generateCode(() => 0)).toBe('AAAAAA');
  });
  it('normalises what people type and rejects the rest', () => {
    expect(normalizeCode(' abc-234 ')).toBe('ABC234');
    expect(normalizeCode('ABC23')).toBeNull();
    expect(normalizeCode('ABC23O')).toBeNull(); // O is not in the alphabet
    expect(normalizeCode(null)).toBeNull();
  });
  it('builds links and reads the code back from a path', () => {
    expect(shareLink('ABC234', 'https://x.app')).toBe('https://x.app/room/ABC234');
    expect(codeFromPath('/room/abc234')).toBe('ABC234');
    expect(codeFromPath('/room/abc234/')).toBe('ABC234');
    expect(codeFromPath('/')).toBeNull();
    expect(codeFromPath('/room/nope')).toBeNull();
    expect(decodeURIComponent(whatsappLink('ABC234', 'https://x.app', 'Mumbai Indians'))).toContain('https://x.app/room/ABC234');
  });
});

describe('identity', () => {
  const store = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  };
  it('creates a random id once and keeps it', () => {
    const s = store();
    const a = loadIdentity(s);
    const b = loadIdentity(s);
    expect(a.id).toMatch(/^p[a-z0-9]{15}$/);
    expect(b.id).toBe(a.id);
  });
  it('trims and limits the nickname', () => {
    expect(cleanNickname('  Sagar   G  ')).toBe('Sagar G');
    expect(cleanNickname('x'.repeat(50))).toHaveLength(NICKNAME_MAX);
  });
});

describe('members and host', () => {
  const members = {
    a: { nickname: 'Ann', team: 'CSK', joinedAt: 1 },
    b: { nickname: 'Bo', team: 'MI', joinedAt: 2 },
    c: { nickname: 'Cy', team: 'CSK', joinedAt: 3 },
  };
  it('lists in join order with presence', () => {
    const list = memberList(members, { a: true, c: true });
    expect(list.map((m) => [m.id, m.online])).toEqual([['a', true], ['b', false], ['c', true]]);
  });
  it('groups by team, online first', () => {
    const g = groupByTeam(memberList(members, { c: true }), ['CSK', 'MI']);
    expect(g[0].members.map((m) => m.id)).toEqual(['c', 'a']);
    expect(g[1].members.map((m) => m.id)).toEqual(['b']);
  });
  it('keeps the host while online, otherwise the earliest online member', () => {
    expect(pickHost(memberList(members, { a: true, b: true }), 'a')).toBe('a');
    expect(pickHost(memberList(members, { b: true, c: true }), 'a')).toBe('b');
    expect(pickHost(memberList(members, {}), 'a')).toBeNull();
  });
  it('only the member who would take over claims host', () => {
    const list = memberList(members, { b: true, c: true });
    expect(shouldClaimHost(list, 'a', 'b')).toBe(true);
    expect(shouldClaimHost(list, 'a', 'c')).toBe(false);
    expect(shouldClaimHost(list, 'b', 'b')).toBe(false); // already host
  });
});

describe('shared replay clock', () => {
  it('steps one ball plus trailing markers', () => {
    expect(startPosition(src)).toBe(1);
    expect(stepFrom(src, 1)).toBe(2);
    expect(stepFrom(src, 2)).toBe(4); // ball, then the innings-end marker comes with it
    expect(stepFrom(src, 4)).toBe(6);
    expect(stepFrom(src, 6)).toBe(6);
  });
  it('is the same ball for everyone at the same server time', () => {
    const state = { position: 1, speed: 1, playing: true, at: 1000 };
    const per = BALL_MS_AT_1X;
    expect(positionAt(src, state, 1000)).toBe(1);
    expect(positionAt(src, state, 1000 + per - 1)).toBe(1);
    expect(positionAt(src, state, 1000 + per)).toBe(2);
    expect(positionAt(src, state, 1000 + 2.5 * per)).toBe(4);
    expect(positionAt(src, state, 1000 + 99 * per)).toBe(6);
  });
  it('speed scales the step and pause freezes it', () => {
    const fast = { position: 1, speed: 10, playing: true, at: 0 };
    expect(positionAt(src, fast, 4000)).toBe(2);
    expect(positionAt(src, { ...fast, playing: false }, 99999)).toBe(1);
  });
  it('knows when the next step lands and when a position was reached', () => {
    const state = { position: 1, speed: 1, playing: true, at: 1000 };
    expect(nextStepAt(src, state, 1500)).toBe(1000 + BALL_MS_AT_1X);
    expect(nextStepAt(src, { ...state, playing: false }, 1500)).toBeNull();
    expect(reachedAt(src, state, 2)).toBe(1000 + BALL_MS_AT_1X);
    expect(reachedAt(src, state, 1)).toBe(1000);
    expect(reachedAt(src, { ...state, playing: false }, 2)).toBeNull();
  });
  it('host controls re-anchor without losing the position', () => {
    let s = initialReplay();
    s = controlReplay(src, s, { type: 'play' }, 5000);
    expect(s).toMatchObject({ position: 1, playing: true, at: 5000 }); // innings opening shows at once
    s = controlReplay(src, s, { type: 'speed', speed: 10 }, 5000 + BALL_MS_AT_1X);
    expect(s).toMatchObject({ position: 2, speed: 10, playing: true });
    s = controlReplay(src, s, { type: 'pause' }, s.at + 4000);
    expect(s).toMatchObject({ position: 4, playing: false });
    expect(controlReplay(src, s, { type: 'pause' }, 0)).toBe(s);
    expect(controlReplay(src, s, { type: 'speed', speed: 7 }, 0)).toBe(s);
  });
});

describe('score aggregation', () => {
  const members = memberList(
    { a: { nickname: 'Ann', team: 'CSK', joinedAt: 1 }, b: { nickname: 'Bo', team: 'MI', joinedAt: 2 }, c: { nickname: 'Cy', team: 'MI', joinedAt: 3 } },
    { a: true },
  );
  const scores = {
    a: { k1: { points: 20, source: 'call' }, k2: { points: 10, source: 'over' } },
    b: { k3: { points: 30, source: 'challenge' } },
    ghost: { k4: { points: 5, source: 'call' } }, // left the room
  };
  it('sums per player, ranks, and handles ties and players who left', () => {
    const { ranking } = aggregate(scores, members, ['CSK', 'MI']);
    expect(ranking.map((r) => [r.id, r.total, r.rank])).toEqual([['a', 30, 1], ['b', 30, 1], ['ghost', 5, 3], ['c', 0, 4]]);
    expect(ranking[0].bySource).toMatchObject({ call: 20, over: 10, challenge: 0 });
    expect(ranking.find((r) => r.id === 'ghost').nickname).toBe('Player');
  });
  it('totals each team from its members', () => {
    const { teams } = aggregate(scores, members, ['CSK', 'MI']);
    expect(teams).toEqual([{ team: 'CSK', total: 30, players: 1 }, { team: 'MI', total: 30, players: 2 }]);
  });
  it('takes the top three', () => {
    expect(topThree(aggregate(scores, members, []).ranking).map((r) => r.id)).toEqual(['a', 'b', 'ghost']);
  });
  it('has stable award keys and Play the over points', () => {
    expect(awardKey('call', '1-4', 'a')).toBe('call-1-4-a');
    expect([overPoints('win'), overPoints('level'), overPoints('loss')]).toEqual([10, 3, 0]);
  });
});
