// The live connection state, shared by the banners and the room. Browser events plus, in a room,
// Firebase's `.info/connected`.
import { useSyncExternalStore } from 'react';

const online0 = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);
let state = { online: online0(), roomConnected: null, update: null, notice: null };
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const set = (patch) => {
  state = { ...state, ...patch };
  emit();
};

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => set({ online: true }));
  window.addEventListener('offline', () => set({ online: false }));
}

/** null when not in a room. */
export const setRoomConnected = (roomConnected) => set({ roomConnected });
/** A function that applies the waiting new version, or null. */
export const setUpdate = (update) => set({ update });
/** One short line (for example a queued call that was too late); the status bar clears it. */
export const setNotice = (text) => set({ notice: text ? { text, at: Date.now() } : null });
export const getNet = () => state;

export function useNet() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
    () => state,
  );
}
