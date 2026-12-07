// Effects settings: "Reduce effects" (turns off the animated backdrop, confetti and sound for slower
// phones) and the sound toggle (crowd roar and cheers, muted by default). Remembered on this device.
// `prefers-reduced-motion` always counts as reduced motion, whatever the settings say.
import { useSyncExternalStore } from 'react';
import { detectLowData } from '../net/network.js';

export const FX_KEY = 'cricngage.fx';
export const DEFAULT_FX = Object.freeze({ reduce: false, sound: false, low: null });

const defaultStorage = () => (typeof localStorage === 'undefined' ? null : localStorage);

export function loadFx(storage = defaultStorage()) {
  try {
    const raw = JSON.parse(storage?.getItem(FX_KEY) ?? 'null');
    return { reduce: raw?.reduce === true, sound: raw?.sound === true, low: typeof raw?.low === 'boolean' ? raw.low : null };
  } catch {
    return { ...DEFAULT_FX };
  }
}

export function saveFx(fx, storage = defaultStorage()) {
  try {
    storage?.setItem(FX_KEY, JSON.stringify({ reduce: Boolean(fx.reduce), sound: Boolean(fx.sound), low: typeof fx.low === 'boolean' ? fx.low : null }));
  } catch {
    // storage unavailable or full: the settings simply do not persist
  }
}

/** Does the browser ask for reduced motion? */
export const prefersReducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What the page should do: `motionOff` stops animation, `soundOn` allows audio. Pure. */
export function effective(fx, reducedPref, autoLow = false) {
  // Low-data: your own choice wins; with none, the browser's Save-Data or 2G hint decides.
  const lowData = typeof fx.low === 'boolean' ? fx.low : Boolean(autoLow);
  const motionOff = Boolean(fx.reduce) || Boolean(reducedPref) || lowData;
  const effectsOff = Boolean(fx.reduce) || lowData;
  return { motionOff, effectsOff, soundOn: Boolean(fx.sound) && !effectsOff, lowData };
}

const connection = () => (typeof navigator === 'undefined' ? null : (navigator.connection ?? null));

// ----- a tiny store so any component can read and change the settings -----
let state = loadFx();
const listeners = new Set();
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const emit = () => listeners.forEach((l) => l());
let snapshot = { ...state, ...effective(state, false, false) };
function refresh() {
  snapshot = { ...state, ...effective(state, prefersReducedMotion(), detectLowData(connection())), lowAuto: typeof state.low !== 'boolean' && detectLowData(connection()) };
}
refresh();
connection()?.addEventListener?.('change', () => {
  refresh();
  emit();
});

export function setFx(patch) {
  state = { ...state, ...patch };
  saveFx(state);
  refresh();
  emit();
}

/** { reduce, sound, low, lowData, lowAuto, motionOff, effectsOff, soundOn } and setters. */
export function useFx() {
  const snap = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
  return { ...snap, setReduce: (reduce) => setFx({ reduce }), setSound: (sound) => setFx({ sound }), setLow: (low) => setFx({ low }) };
}

/** The current settings without React (for one-off effects such as sound). */
export const getFx = () => snapshot;
