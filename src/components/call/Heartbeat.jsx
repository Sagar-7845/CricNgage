import { useEffect, useRef, useState } from 'react';
import { beatPeriod } from '../../match/drs.js';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let audio = null;
/** Create the audio context on a tap (browsers need a gesture). Returns false if Web Audio is missing. */
export function enableHeartbeatSound() {
  const Ctx = typeof window !== 'undefined' ? window.AudioContext ?? window.webkitAudioContext : null;
  if (!Ctx) return false;
  audio ??= new Ctx();
  audio.resume?.();
  return true;
}

/** One soft "lub-dub", synthesised: two short low sine thumps. */
function thump() {
  if (!audio) return;
  const t = audio.currentTime;
  [0, 0.17].forEach((delay, i) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(i === 0 ? 62 : 50, t + delay);
    gain.gain.setValueAtTime(0.0001, t + delay);
    gain.gain.exponentialRampToValueAtTime(i === 0 ? 0.22 : 0.15, t + delay + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.16);
    osc.connect(gain).connect(audio.destination);
    osc.start(t + delay);
    osc.stop(t + delay + 0.2);
  });
}

/**
 * A heartbeat for a waiting call: a pulsing mark that speeds up as the lock approaches, a
 * "lub-dub" vibration where the Vibration API exists (Android), and an optional soft synthesised
 * thump (muted unless `sound`). With reduced motion there is no pulse and no vibration: the
 * seconds left are shown as text instead.
 *  openedAt  when the window opened (ms)      seconds  its length
 */
export function Heartbeat({ openedAt, seconds, sound = false }) {
  const [period, setPeriod] = useState(() => beatPeriod(0, seconds));
  const reduced = reducedMotion();
  const soundRef = useRef(sound);
  soundRef.current = sound;

  useEffect(() => {
    let timer;
    const beat = () => {
      const next = beatPeriod(Date.now() - openedAt, seconds);
      setPeriod(next);
      if (!reduced && typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([45, 80, 45]);
      if (soundRef.current) thump();
      timer = setTimeout(beat, next);
    };
    beat();
    return () => {
      clearTimeout(timer);
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(0);
    };
  }, [openedAt, seconds, reduced]);

  return (
    <span className="heart" style={{ '--beat': `${period}ms` }} aria-hidden="true">
      <svg viewBox="0 0 120 40" className="heart__line">
        <polyline points="0,20 28,20 36,20 42,6 50,34 58,12 64,20 120,20" />
      </svg>
      <span className="heart__dot" />
    </span>
  );
}
