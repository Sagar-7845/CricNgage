// Effects settings: "Reduce effects" (turns off the animated backdrop, confetti and sound for slower
// phones) and the sound toggle (crowd roar and cheers, muted by default). Remembered on this device.
// `prefers-reduced-motion` always counts as reduced motion, whatever the settings say.
import { useSyncExternalStore } from 'react';

export const FX_KEY = 'cricngage.fx';
export const DEFAULT_FX = Object.freeze({ reduce: false, sound: false });

const defaultStorage = () => (typeof localStorage === 'undefined' ? null : localStorage);

export function loadFx(storage = defaultStorage()) {
  try {
    const raw = JSON.parse(storage?.getItem(FX_KEY) ?? 'null');
    return { reduce: raw?.reduce === true, sound: raw?.sound === true };
  } catch {
    return { ...DEFAULT_FX };
  }
}

export function saveFx(fx, storage = defaultStorage()) {
  try {
    storage?.setItem(FX_KEY, JSON.stringify({ reduce: Boolean(fx.reduce), sound: Boolean(fx.sound) }));
  } catch {
    // storage unavailable or full: the settings simply do not persist
  }
}

/** Does the browser ask for reduced motion? */
export const prefersReducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What the page should do: `motionOff` stops animation, `soundOn` allows audio. Pure. */
export function effective(fx, reducedPref) {
  const motionOff = Boolean(fx.reduce) || Boolean(reducedPref);
  return { motionOff, effectsOff: Boolean(fx.reduce), soundOn: Boolean(fx.sound) && !fx.reduce };
}

// ----- a tiny store so any component can read and change the settings -----
let state = loadFx();
const listeners = new Set();
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const emit = () => listeners.forEach((l) => l());
let snapshot = { ...state, ...effective(state, false) };
function refresh() {
  snapshot = { ...state, ...effective(state, prefersReducedMotion()) };
}
refresh();

export function setFx(patch) {
  state = { ...state, ...patch };
  saveFx(state);
  refresh();
  emit();
}

/** { reduce, sound, motionOff, effectsOff, soundOn } and setters. */
export function useFx() {
  const snap = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
  return { ...snap, setReduce: (reduce) => setFx({ reduce }), setSound: (sound) => setFx({ sound }) };
}

/** The current settings without React (for one-off effects such as sound). */
export const getFx = () => snapshot;
