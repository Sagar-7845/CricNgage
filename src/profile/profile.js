// Your profile on the server: name, points, rank, and your account. Renaming, saving a guest as an
// account, signing in to one and signing out. No React here; the server is passed in, so it can
// be tested with a pretend one.
import { HOLD_KEY } from '../experiences/store.js';
import { passwordProblem, usernameProblem } from './account.js';
import { rankFor } from './rank.js';

export const NAME_MAX = 20;
// the guest the "choose a display name" question was last answered or skipped for
export const NAME_ASKED_KEY = 'cricngage.name-asked';

/** A name the server will accept, or null. */
export function cleanName(text) {
  const name = String(text ?? '').trim();
  return name.length >= 1 && name.length <= NAME_MAX ? name : null;
}

const OFFLINE = 'Could not reach the server. Try again.';

export function createProfileStore({ api, storage = globalThis.localStorage }) {
  let state = { status: 'idle', userId: null, name: null, username: null, points: 0, tickets: 0, rank: rankFor(0), askName: false, busy: null, message: null };
  const listeners = new Set();
  const signOutHooks = new Set(); // other parts of the app that keep things for this person
  let guest = 0; // goes up at each change of person, so a late answer about the old one is ignored

  function set(patch) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  }

  function read(key) {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  }

  function write(key, value) {
    try {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    } catch {
      // storage is blocked: nothing to keep
    }
  }

  function show(profile) {
    api.setName?.(profile.name); // if a guest login is ever made again, use this name
    const username = profile.username ?? null;
    set({
      status: 'ready',
      userId: profile.user_id,
      name: profile.name,
      username,
      points: profile.points,
      tickets: profile.tickets ?? 0,
      rank: rankFor(profile.points),
      // a guest still called "Guest" is asked once for a display name
      askName: profile.name === 'Guest' && !username && read(NAME_ASKED_KEY) !== profile.user_id,
    });
  }

  async function load() {
    if (state.status === 'idle') set({ status: 'loading' });
    const asked = guest;
    try {
      const profile = await api.request('GET', '/me');
      if (asked !== guest) return;
      show(profile);
      const ended = api.takeEnded?.();
      if (ended) set({ message: { kind: 'error', text: `Your sign-in as ${ended} ended. Sign in again to get your tickets and points back.` } });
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

  /** The "choose a display name" question: answered with a name, or skipped (null). */
  async function answerName(text) {
    if (text === null) {
      write(NAME_ASKED_KEY, state.userId);
      set({ askName: false });
      return true;
    }
    const done = await rename(text);
    if (done) {
      write(NAME_ASKED_KEY, state.userId);
      set({ askName: false, message: null });
    }
    return done;
  }

  /** Put a username and password on the guest you are now: same id, same tickets and points. */
  async function saveAccount(usernameText, password) {
    const username = String(usernameText ?? '').trim();
    const problem = usernameProblem(username) || passwordProblem(password);
    if (problem) {
      set({ message: { kind: 'error', text: problem } });
      return false;
    }
    set({ busy: 'save', message: null });
    try {
      const profile = await api.request('POST', '/auth/account', { body: { username, password } });
      api.markAccount?.(profile.username);
      show(profile);
      set({ busy: null, message: { kind: 'ok', text: `Saved. Sign in as ${profile.username} on any device to get your tickets and points back.` } });
      return true;
    } catch (e) {
      const known = e?.status === 409 || e?.status === 422;
      set({ busy: null, message: { kind: 'error', text: known ? e.detail : OFFLINE } });
      return false;
    }
  }

  /** Someone else is now signed in on this device: forget what belonged to the one before. */
  function forgetPerson() {
    guest += 1;
    write(HOLD_KEY, null);
    signOutHooks.forEach((hook) => hook());
  }

  /**
   * Sign in to a saved account. The guest you were is left behind (the screen warns first).
   * `beforeSwitch` runs after the password is accepted, still as the old guest (leaving a room).
   */
  async function signIn(usernameText, password, beforeSwitch) {
    const username = String(usernameText ?? '').trim();
    if (!username || !password) {
      set({ message: { kind: 'error', text: 'Type your username and password.' } });
      return false;
    }
    set({ busy: 'sign-in', message: null });
    try {
      await api.signIn(username, password, beforeSwitch);
    } catch (e) {
      // 401 is one message for any wrong pair; 429 says how long the lock lasts
      const known = e?.status === 401 || e?.status === 429;
      set({ busy: null, message: { kind: 'error', text: known ? e.detail : OFFLINE } });
      return false;
    }
    forgetPerson();
    set({ status: 'loading', name: null, username: null, points: 0, tickets: 0, rank: rankFor(0), askName: false });
    await load();
    set({ busy: null, message: { kind: 'ok', text: `Signed in as ${state.username ?? username}. Your tickets and points are back.` } });
    return true;
  }

  /** Drop this login and start a fresh guest. Held places belonged to the one before. */
  async function signOut() {
    const account = state.username;
    set({ busy: 'sign-out', message: null });
    forgetPerson();
    try {
      api.setName?.('Guest'); // the new guest starts with the plain name
      await api.signOut();
      set({ status: 'loading', userId: null, name: null, username: null, points: 0, tickets: 0, rank: rankFor(0), askName: false });
      await load();
      const text = account
        ? `Signed out of ${account}. Sign in again any time to get your tickets back.`
        : 'Signed out. You are now a new guest.';
      set({ busy: null, message: { kind: 'ok', text } });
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
    answerName,
    saveAccount,
    signIn,
    signOut,
    /** Is a place held on this device right now (it would be left behind)? */
    holding: () => Boolean(read(HOLD_KEY)),
    clearMessage: () => set({ message: null }),
    onSignOut: (hook) => {
      signOutHooks.add(hook);
      return () => signOutHooks.delete(hook);
    },
  };
}
