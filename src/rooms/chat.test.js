import { describe, expect, it } from 'vitest';
import { KEEP_MESSAGES, MAX_LENGTH, REACTIONS, ballLabel, checkRate, cleanText, prepareMessage, systemCards, unreadCount, visibleMessages } from './chat.js';

describe('message limits', () => {
  it('accepts up to 300 characters and rejects more', () => {
    expect(prepareMessage('a'.repeat(MAX_LENGTH)).ok).toBe(true);
    expect(prepareMessage('a'.repeat(MAX_LENGTH + 1))).toEqual({ ok: false, reason: 'too-long' });
  });
  it('rejects empty and whitespace-only messages and tidies spaces', () => {
    expect(prepareMessage('   ')).toEqual({ ok: false, reason: 'empty' });
    expect(prepareMessage('  what   a  shot ')).toEqual({ ok: true, text: 'what a shot' });
  });
  it('has six reactions', () => {
    expect(REACTIONS).toHaveLength(6);
  });
});

describe('word filter', () => {
  it('masks bad words, keeping the first letter and everything else', () => {
    expect(cleanText('this is shit lol')).toBe('this is s*** lol');
    expect(cleanText('FUCK that')).toBe('F*** that');
    expect(prepareMessage('what the fuck').text).toBe('what the f***');
  });
  it('leaves normal words alone', () => {
    expect(cleanText('assassin class scunthorpe')).toBe('assassin class scunthorpe');
  });
});

describe('rate limit', () => {
  it('allows one message per second', () => {
    expect(checkRate(0, 5000)).toEqual({ ok: true, waitMs: 0 });
    expect(checkRate(5000, 5400)).toEqual({ ok: false, waitMs: 600 });
    expect(checkRate(5000, 6000).ok).toBe(true);
  });
});

describe('message list and unread', () => {
  const msgs = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${String(i).padStart(4, '0')}`, { ts: i, pid: 'x', kind: 'user', text: `m${i}` }]));
  it('keeps the latest 100 in time order', () => {
    const v = visibleMessages(msgs(150));
    expect(v).toHaveLength(KEEP_MESSAGES);
    expect(v[0].text).toBe('m50');
    expect(v.at(-1).text).toBe('m149');
  });
  it('orders by time even when keys do not', () => {
    const v = visibleMessages({ zzz: { ts: 1 }, aaa: { ts: 2 } });
    expect(v.map((m) => m.key)).toEqual(['zzz', 'aaa']);
  });
  it('counts unread from others, ignoring system cards and your own', () => {
    const list = [
      { ts: 1, pid: 'a', kind: 'user' },
      { ts: 5, pid: 'a', kind: 'user' },
      { ts: 6, pid: 'me', kind: 'user' },
      { ts: 7, pid: 'a', kind: 'reaction' },
      { ts: 8, kind: 'system' },
    ];
    expect(unreadCount(list, 2, 'me')).toBe(2);
    expect(unreadCount(list, 99, 'me')).toBe(0);
  });
});

describe('over and ball label and system cards', () => {
  const ball = (seq, label, extra = {}) => ({ type: 'ball', seq, label, bowler: 'JJ Bumrah', batter: 'S Samson', runs: { batter: 0 }, wickets: [], review: null, ...extra });
  it('labels a message with the latest ball', () => {
    expect(ballLabel([])).toBe('');
    expect(ballLabel([ball(1, '13.6'), { type: 'innings-end' }, ball(3, '14.3')])).toBe('14.3');
  });
  it('makes cards for wickets, sixes and reviews with stable keys', () => {
    const events = [
      ball(1, '1.1', { wickets: [{ playerOut: 'S Samson', kind: 'bowled' }] }),
      ball(2, '1.2', { runs: { batter: 6 } }),
      ball(3, '1.3', { review: { by: 'Mumbai Indians', decision: 'struck down', umpiresCall: false } }),
      ball(4, '1.4', { wickets: [{ playerOut: 'X', kind: 'retired hurt' }] }),
      ball(5, '1.5'),
    ];
    const cards = systemCards(events);
    expect(cards.map((c) => c.tone)).toEqual(['wicket', 'six', 'review']);
    expect(cards[0].text).toMatch(/Wicket: Samson bowled/);
    expect(cards[1].text).toMatch(/Six: Samson/);
    expect(cards[2].text).toMatch(/Review by Mumbai Indians: struck down/);
    expect(new Set(cards.map((c) => c.key)).size).toBe(3);
    expect(systemCards(events)).toEqual(cards); // same cards every time: duplicate posts are harmless
  });
});
