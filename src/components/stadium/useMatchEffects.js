import { useEffect, useRef, useState } from 'react';
import { effectForNewBall, towersLit } from './effects.js';

/**
 * Backdrop state for the match: the latest six or wicket effect, and how many floodlight towers
 * are on. Towers switch on one by one (350 ms apart) when the match starts; if the page opens
 * mid-match (a jump, a refresh) they are simply on.
 */
export function useMatchEffects(events, { started, instant = false }) {
  const prev = useRef(events.length);
  const [effect, setEffect] = useState(null);
  const [step, setStep] = useState(() => (started ? 4 : 0));
  const first = useRef(true);

  useEffect(() => {
    const e = effectForNewBall(prev.current, events);
    prev.current = events.length;
    if (e) setEffect(e);
  }, [events]);

  useEffect(() => {
    if (!started) {
      setStep(0);
      return undefined;
    }
    if (first.current && events.length > 1) {
      first.current = false;
      setStep(4);
      return undefined;
    }
    first.current = false;
    if (instant) {
      setStep(4);
      return undefined;
    }
    const timers = [1, 2, 3, 4].map((n) => setTimeout(() => setStep(n), n * 350));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, instant]);

  return { effect, lit: towersLit(started, step) };
}
