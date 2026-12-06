import { useCallback, useEffect, useRef, useState } from 'react';
import { bannerForBall } from '../match/banners.js';
import { freshBanners } from './manager.js';

/**
 * Broadcast banners for the newest ball, queued for the overlay manager. A banner that has not
 * had its turn within 2.5 seconds is dropped (the ball has moved on). Returns the banner at the
 * head of the queue, `shown(key)` for the banner to call when it appears, and `done(key)`.
 */
export function useBanners(events, enabled) {
  const [queue, setQueue] = useState([]);
  const prev = useRef(events.length);
  useEffect(() => {
    const b = bannerForBall(prev.current, events);
    prev.current = events.length;
    if (b && enabled) setQueue((q) => [...q, { ...b, at: Date.now() }].slice(-3));
  }, [events, enabled]);
  useEffect(() => {
    if (!enabled) setQueue([]);
  }, [enabled]);
  useEffect(() => {
    if (!queue.length) return undefined;
    const t = setInterval(() => setQueue((q) => { const keep = q.filter((b) => b.shownAt || freshBanners([b], Date.now()).length); return keep.length === q.length ? q : keep; }), 400);
    return () => clearInterval(t);
  }, [queue.length]);
  const shown = useCallback((key) => setQueue((q) => q.map((b) => (b.key === key && !b.shownAt ? { ...b, shownAt: Date.now() } : b))), []);
  const done = useCallback((key) => setQueue((q) => q.filter((b) => b.key !== key)), []);
  return { head: queue[0] ?? null, shown, done };
}
