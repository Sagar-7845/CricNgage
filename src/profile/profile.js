// Your profile on the server: guest name and points, renaming, and signing out.
// No React here; the server is passed in, so it can be tested with a pretend one.
import { HOLD_KEY } from '../experiences/store.js';
import { rankFor } from './rank.js';

export const NAME_MAX = 20;

/** A name the server will accept, or null. */
export function cleanName(text) {
  const name = String(text ?? '').trim();
  return name.length >= 1 && name.length <= NAME_MAX ? name : null;
}

export function createProfileStore({ api, storage = globalThis.localStorage }) {
  let state = { status: 'idle', name: null, points: 0, rank: rankFor(0), busy: null, message: null };
  const listeners = new Set();
  const signOutHooks = new Set(); // other parts of the app that keep things for this guest
  let guest = 0; // goes up at each sign-out, so a late answer about the old guest is ignored

  function set(patch) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  }

  function show(profile) {
    api.setName?.(profile.name); // if the login is ever made again, use this name
    set({ status: 'ready', name: profile.name, points: profile.points, rank: rankFor(profile.points) });
  }

  async function load() {
    if (state.status === 'idle') set({ status: 'loading' });
    const asked = guest;
    try {
      const profile = await api.request('GET', '/me');
      if (asked === guest) show(profile);
    } catch {
      // keep what is on screen; the chip says "Guest" until the server answers
      if (asked === guest && state.status === 'loading') set({ status: 'failed' });
    }
  }

  async function rename(text) {
    const name = cleanName(text);
    if (!name) {
      set({ message: { kind: 'error', text: `Use 1 to ${NAME_MAX} characters.` } });
      return false;
    }
    set({ busy: 'rename', message: null });
    try {
      show(await api.request('PATCH', '/me', { body: { name } }));
      set({ busy: null, message: { kind: 'ok', text: 'Name changed.' } });
      return true;
    } catch {
      set({ busy: null, message: { kind: 'error', text: 'Could not change the name. Try again.' } });
      return false;
    }
  }

  /** Drop this guest's login and start a fresh guest. Held places belonged to the old guest. */
  async function signOut() {
    set({ busy: 'sign-out', message: null });
    guest += 1;
    try {
      storage.removeItem(HOLD_KEY);
    } catch {
      // storage is blocked: nothing was saved there
    }
    signOutHooks.forEach((hook) => hook());
    try {
      api.setName?.('Guest'); // the new guest starts with the plain name
      await api.signOut();
      set({ status: 'loading', name: null, points: 0, rank: rankFor(0) });
      await load();
      set({ busy: null, message: { kind: 'ok', text: 'Signed out. You are now a new guest.' } });
    } catch {
      set({ busy: null, status: 'failed', message: { kind: 'error', text: 'Signed out. A new guest login will be made when the server answers.' } });
    }
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load,
    rename,
    signOut,
    clearMessage: () => set({ message: null }),
    onSignOut: (hook) => {
      signOutHooks.add(hook);
      return () => signOutHooks.delete(hook);
    },
  };
}
