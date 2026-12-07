import { describe, expect, it, vi } from 'vitest';
import matchJson from '../data/ipl-1529276.json';
import captainModel from '../data/captain-model.json';
import { candidateMoments, rankMoments, roomMoments, withScores } from './catchup.js';
import { CAPTION_TIMEOUT_MS, captionRequest, clamp, describe as describeMoment, fetchCaptions, resolveCaptions, templateCaption } from './captions.js';
import { parseCricsheet } from './cricsheet.js';

const { info, events } = parseCricsheet(matchJson);
const moments = withScores(rankMoments(candidateMoments(events, info, { model: captainModel })), events, info);
const wordCount = (s) => s.trim().split(/\s+/).length;

describe('captions', () => {
  it('every template caption is at most 12 words', () => {
    for (const m of moments) expect(wordCount(templateCaption(m))).toBeLessThanOrEqual(12);
    expect(wordCount(clamp('a b c d e f g h i j k l m n o'))).toBe(12);
  });
  it('a moment is described with match facts only: no nicknames or ids of people', () => {
    const entry = { id: 'e1', playerId: 'secret-id', feature: 'challenge', points: 20, ball: events.find((e) => e.type === 'ball').label, reason: '', at: 0 };
    const room = roomMoments([entry], events, () => 'Sagar the Nickname');
    const body = JSON.stringify(captionRequest('CSK v MI', [...moments, ...room]));
    expect(body).not.toContain('Sagar the Nickname');
    expect(body).not.toContain('secret-id');
    expect(describeMoment(room[0]).k).toBe('room');
  });
  it('sends all moments in one request and uses the answer', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ source: 'ai', captions: { [moments[0].id]: 'Huge swing of the bat out there today friends' } }) });
    const r = await fetchCaptions('CSK v MI', moments, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).moments).toHaveLength(moments.length);
    expect(r.source).toBe('ai');
  });
  it('falls back to templates on an error, a bad status or a timeout', async () => {
    const down = await fetchCaptions('x', moments, { fetchImpl: vi.fn().mockRejectedValue(new Error('offline')) });
    expect(down).toEqual({ captions: {}, source: 'fallback' });
    const bad = await fetchCaptions('x', moments, { fetchImpl: vi.fn().mockResolvedValue({ ok: false }) });
    expect(bad.source).toBe('fallback');
    const hang = await fetchCaptions('x', moments, { fetchImpl: () => new Promise(() => {}), timeoutMs: 30 });
    expect(hang.source).toBe('fallback');
    expect(CAPTION_TIMEOUT_MS).toBe(4000);
    const r = await resolveCaptions('x', moments, { fetchImpl: vi.fn().mockRejectedValue(new Error('x')) });
    expect(Object.keys(r.captions)).toHaveLength(moments.length);
    expect(r.source).toBe('fallback');
  });
  it('uses cached captions and only asks for the rest; caches only AI text', async () => {
    const cache = { read: async () => ({ [moments[0].id]: 'Cached line here' }), write: vi.fn().mockResolvedValue() };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ source: 'ai', captions: { [moments[1].id]: 'Fresh AI line here' } }) });
    const r = await resolveCaptions('x', moments, { cache, fetchImpl });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).moments.map((m) => m.id)).not.toContain(moments[0].id);
    expect(r.captions[moments[0].id]).toBe('Cached line here');
    expect(r.captions[moments[1].id]).toBe('Fresh AI line here');
    expect(cache.write).toHaveBeenCalledWith({ [moments[1].id]: 'Fresh AI line here' });
  });
});
