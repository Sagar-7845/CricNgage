import { useEffect, useRef } from 'react';
import { useFx } from '../../fx/fx.js';
import { groan, ooh, roar, setCrowdTension, startCrowd, stopCrowd } from '../../fx/sound.js';
import { isWicketKind } from '../../match/cricsheet.js';

/**
 * The living crowd (all optional, off by default): a murmur that follows `tension`, a roar on a six
 * or four, a groan on a wicket and an "ooh" on a dot ball in the death overs. It stops when the tab is
 * hidden or sound is off. One-shot sounds play only when exactly one new ball arrived (never on a jump).
 */
export function useCrowd(events, tension, { quiet = false } = {}) {
  const { soundOn } = useFx();
  const t = useRef(tension);
  t.current = tension;

  useEffect(() => {
    if (!soundOn || quiet) {
      stopCrowd();
      return undefined;
    }
    const sync = () => (document.hidden ? stopCrowd() : startCrowd(t.current));
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      stopCrowd();
    };
  }, [soundOn, quiet]);

  useEffect(() => {
    setCrowdTension(tension);
  }, [tension]);

  const prev = useRef(events.length);
  useEffect(() => {
    const was = prev.current;
    prev.current = events.length;
    if (!soundOn || quiet || document.hidden || events.length !== was + 1) return;
    const e = events[events.length - 1];
    if (e.type !== 'ball') return;
    if (e.wickets.some((w) => isWicketKind(w.kind))) groan();
    else if (e.runs.batter === 6) roar(0.9);
    else if (e.runs.batter === 4) roar(0.5);
    else if (e.legal && e.runs.total === 0 && e.over >= 15) ooh();
  }, [events, soundOn, quiet]);
}
