import { useEffect, useRef, useState } from 'react';
import { isBurst, isDelayed } from '../net/delayed.js';

/**
 * "Score may be delayed": no new ball for longer than the replay speed explains. When updates
 * resume in a burst, nothing is replayed ball by ball: `onBurst(sinceSeq)` asks for one Catch-up
 * prompt instead (the broadcast banners and effects only fire for a single new ball anyway).
 */
export function useDelayedFeed({ eventCount, status, enabled, onBurst }) {
  const last = useRef({ count: eventCount, at: Date.now() });
  const [now, setNow] = useState(() => Date.now());
  const [delayed, setDelayed] = useState(false);
  const burst = useRef(onBurst);
  burst.current = onBurst;
  const wasDelayed = useRef(false);

  // an update arrived
  useEffect(() => {
    const prev = last.current;
    if (eventCount === prev.count) return;
    const added = eventCount - prev.count;
    if (enabled && added > 0 && isBurst(added, wasDelayed.current)) burst.current?.(prev.count - 1);
    last.current = { count: eventCount, at: Date.now() };
    wasDelayed.current = false;
    setDelayed(false);
  }, [eventCount, enabled]);

  // a quiet clock tick, only while something could be late
  useEffect(() => {
    if (!enabled || !status.playing || status.finished) return undefined;
    const t = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(t);
  }, [enabled, status.playing, status.finished]);

  useEffect(() => {
    const late = enabled && isDelayed({ playing: status.playing, finished: status.finished, speed: status.speed, lastUpdateAt: last.current.at, now });
    if (late) wasDelayed.current = true;
    setDelayed(late);
  }, [now, enabled, status.playing, status.finished, status.speed]);

  return delayed;
}
