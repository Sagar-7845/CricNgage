import { describe, expect, it, vi } from 'vitest';
import { CARD_H, CARD_W, cardModel, drawCard, shareOrDownload } from './shareCard.js';

const info = { teams: ['Chennai Super Kings', 'Mumbai Indians'], event: 'Indian Premier League', season: '2025', result: 'Chennai Super Kings won by 103 runs' };
const standings = {
  ranking: [
    { id: 'a', nickname: 'Karthik', team: 'Chennai Super Kings', total: 825, rank: 1 },
    { id: 'b', nickname: 'Rohan', team: 'Mumbai Indians', total: 734, rank: 2 },
    { id: 'me', nickname: 'You', team: 'Mumbai Indians', total: 10, rank: 3 },
    { id: 'd', nickname: 'Fourth', team: 'Mumbai Indians', total: 1, rank: 4 },
  ],
  teams: [{ team: 'Chennai Super Kings', total: 825 }, { team: 'Mumbai Indians', total: 745 }],
};

describe('share card', () => {
  it('is 1080 by 1350 and holds the match, the top 3, team totals and the app name', () => {
    expect([CARD_W, CARD_H]).toEqual([1080, 1350]);
    const m = cardModel({ info, standings, me: 'me' });
    expect(m.app).toBe('CricNgage');
    expect(m.title).toBe('CSK v MI');
    expect(m.top3).toHaveLength(3);
    expect(m.top3[2].isMe).toBe(true);
    expect(m.teams.map((t) => t.total)).toEqual([825, 745]);
  });
  it('draws without error on a fake canvas, including a room with no points', () => {
    const calls = [];
    const ctx = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : (...a) => calls.push([k, a])), set: () => true });
    const c = Object.fromEntries(['--c-pitch', '--c-sky-bottom', '--c-surface', '--c-surface-raised', '--c-cream', '--c-chalk', '--c-action', '--c-mi-fill', '--c-csk-fill', '--c-default-fill', '--c-mi-gold'].map((k) => [k, '#123456']));
    drawCard(ctx, cardModel({ info, standings, me: 'me' }), c);
    drawCard(ctx, cardModel({ info, standings: { ranking: [], teams: [] }, me: 'x' }), c);
    expect(calls.some(([k, a]) => k === 'fillText' && a[0] === 'CricNgage')).toBe(true);
  });
  it('shares a file on phones and downloads elsewhere', async () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    const nav = { canShare: () => true, share: vi.fn().mockResolvedValue() };
    expect(await shareOrDownload(blob, 'a.png', 't', { nav, coarse: true })).toBe('shared');
    expect(nav.share).toHaveBeenCalledTimes(1);

    const click = vi.fn();
    const doc = { createElement: () => ({ click, remove() {} }), body: { appendChild() {} } };
    const url = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
    expect(await shareOrDownload(blob, 'a.png', 't', { nav, coarse: false, doc, url })).toBe('downloaded');
    expect(click).toHaveBeenCalledTimes(1);
    expect(nav.share).toHaveBeenCalledTimes(1);

    const abort = { canShare: () => true, share: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' })) };
    expect(await shareOrDownload(blob, 'a.png', 't', { nav: abort, coarse: true })).toBe('cancelled');
  });
});
