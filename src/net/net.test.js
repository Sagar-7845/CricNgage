import { describe, expect, it } from 'vitest';
import { BACK_MS, STATUS_TEXT, bannerKind, detectLowData, linkState } from './network.js';
import { createOutbox, enqueue, expiredNote, flush } from './outbox.js';
import { BURST_BALLS, expectedGapMs, isBurst, isDelayed } from './delayed.js';
import { PRIORITY, pickOverlay, pickStatus } from '../overlays/manager.js';
import { resolveCaptions } from '../match/captions.js';

describe('connection state', () => {
  it('offline wins; a dropped room link says reconnecting; otherwise online', () => {
    expect(linkState({ online: false, roomConnected: true, inRoom: true })).toBe('offline');
    expect(linkState({ online: true, roomConnected: false, inRoom: true })).toBe('reconnecting');
    expect(linkState({ online: true, roomConnected: false, inRoom: false })).toBe('online');
    expect(linkState({ online: true, roomConnected: null, inRoom: false })).toBe('online');
  });
  it('coming back from a bad link gives a brief back, nothing otherwise', () => {
    expect(bannerKind('offline', 'online')).toBe('back');
    expect(bannerKind('reconnecting', 'online')).toBe('back');
    expect(bannerKind('online', 'online')).toBe('online');
    expect(bannerKind('online', 'offline')).toBe('offline');
    expect(BACK_MS).toBeLessThan(4000);
  });
  it('says what the spec says', () => {
    expect(STATUS_TEXT.offline).toBe('Offline: demo and solo still work');
    expect(STATUS_TEXT.reconnecting).toBe('Reconnecting… your calls are saved');
    expect(STATUS_TEXT.back).toBe('Back online');
  });
});

describe('status notices in the overlay manager', () => {
  it('pick the most urgent, and never join the modal priority list', () => {
    expect(pickStatus({ offline: true, back: true })).toBe('offline');
    expect(pickStatus({ update: true, offline: true })).toBe('update');
    expect(pickStatus({ reconnecting: true, notice: true })).toBe('reconnecting');
    expect(pickStatus({})).toBeNull();
    expect(PRIORITY).not.toContain('offline');
    expect(pickOverlay({ call: true, offline: true })).toBe('call'); // a call sheet is never hidden by a notice
  });
});

describe('low-data detection', () => {
  it('save-data and 2G count; 4G and unknown do not', () => {
    expect(detectLowData({ saveData: true, effectiveType: '4g' })).toBe(true);
    expect(detectLowData({ effectiveType: '2g' })).toBe(true);
    expect(detectLowData({ effectiveType: 'slow-2g' })).toBe(true);
    expect(detectLowData({ effectiveType: '3g' })).toBe(false);
    expect(detectLowData({ effectiveType: '4g', saveData: false })).toBe(false);
    expect(detectLowData(undefined)).toBe(false);
  });
});

describe('outbox', () => {
  const item = (id, kind, extra = {}) => ({ id, kind, run: async () => {}, ...extra });
  it('sends in the order queued', async () => {
    const order = [];
    let box = createOutbox();
    for (const id of ['a', 'b', 'c']) box = enqueue(box, item(id, 'chat', { run: async () => order.push(id) }));
    const r = await flush(box, 1000);
    expect(order).toEqual(['a', 'b', 'c']);
    expect(r.rest).toEqual([]);
  });
  it('drops a call whose lock time passed, keeps the rest, and says so in one line', async () => {
    const sent = [];
    let box = createOutbox();
    box = enqueue(box, item('c1', 'call', { lockAt: 500, run: async () => sent.push('c1') }));
    box = enqueue(box, item('m1', 'chat', { run: async () => sent.push('m1') }));
    box = enqueue(box, item('c2', 'call', { lockAt: 5000, run: async () => sent.push('c2') }));
    const r = await flush(box, 1000);
    expect(sent).toEqual(['m1', 'c2']);
    expect(r.expired.map((e) => e.id)).toEqual(['c1']);
    expect(expiredNote(r.expired)).toBe('One queued call was too late and was not sent.');
    expect(expiredNote([])).toBeNull();
    expect(expiredNote([{ kind: 'call' }, { kind: 'call' }])).toBe('2 queued calls were too late and were not sent.');
  });
  it('stops at the first failure and keeps it and everything after, so order holds', async () => {
    const sent = [];
    let fail = true;
    let box = createOutbox();
    box = enqueue(box, item('a', 'chat', { run: async () => sent.push('a') }));
    box = enqueue(box, item('b', 'chat', { run: async () => { if (fail) throw new Error('down'); sent.push('b'); } }));
    box = enqueue(box, item('c', 'chat', { run: async () => sent.push('c') }));
    const first = await flush(box, 0);
    expect(sent).toEqual(['a']);
    expect(first.rest.map((i) => i.id)).toEqual(['b', 'c']);
    fail = false;
    await flush(first.rest, 0);
    expect(sent).toEqual(['a', 'b', 'c']);
  });
});

describe('delayed feed', () => {
  it('expects a ball every 40 s at 1x and sooner when faster', () => {
    expect(expectedGapMs(1)).toBeGreaterThan(40000);
    expect(expectedGapMs(10)).toBeLessThan(expectedGapMs(1));
  });
  it('is late only while playing and past the expected gap', () => {
    const base = { playing: true, finished: false, speed: 1, lastUpdateAt: 0 };
    expect(isDelayed({ ...base, now: 30000 })).toBe(false);
    expect(isDelayed({ ...base, now: 60000 })).toBe(true);
    expect(isDelayed({ ...base, now: 60000, playing: false })).toBe(false);
    expect(isDelayed({ ...base, now: 60000, finished: true })).toBe(false);
    expect(isDelayed({ ...base, speed: 10, now: 20000 })).toBe(true);
  });
  it('a burst after a stall is summarised, a single ball is not', () => {
    expect(isBurst(BURST_BALLS, true)).toBe(true);
    expect(isBurst(1, true)).toBe(false);
    expect(isBurst(5, false)).toBe(false);
  });
});

describe('captions without a network', () => {
  it('offline gives template captions and never touches the cache or the network', async () => {
    const moment = { id: 'm1', kind: 'six', facts: {} };
    const cache = { read: () => { throw new Error('no cache offline'); } };
    const r = await resolveCaptions('MI v CSK', [moment], { cache, offline: true });
    expect(r.source).toBe('fallback');
    expect(typeof r.captions.m1).toBe('string');
  });
});
