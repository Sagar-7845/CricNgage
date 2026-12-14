// Accounts in the web app: the rules, the profile store, the API client and the screens.
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ApiError, SESSION_KEY, createApiClient } from '../api/client.js';
import { AccountForm, GuestSignOut, NameForm, RoomSignOut } from '../components/profile/AccountForms.jsx';
import { HOLD_KEY } from '../experiences/store.js';
import { NOT_INCLUDED, leftBehind, passwordProblem, usernameProblem } from './account.js';
import { NAME_ASKED_KEY, createProfileStore } from './profile.js';

const draw = (Component, props) => renderToStaticMarkup(h(Component, props));
const noop = () => {};

function memoryStorage() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}

describe('account rules (the same as the server)', () => {
  it('accepts 3 to 20 letters, digits or underscores', () => {
    for (const ok of ['abc', 'Sagar_7', 'A'.repeat(20), ' padded ']) expect(usernameProblem(ok)).toBeNull();
    for (const bad of ['ab', 'A'.repeat(21), 'has space', 'dash-ed', 'émile', '']) expect(usernameProblem(bad)).toMatch(/3 to 20/);
  });

  it('needs a password of at least 8 characters', () => {
    expect(passwordProblem('seven77')).toMatch(/at least 8/);
    expect(passwordProblem('eight888')).toBeNull();
    expect(passwordProblem('x'.repeat(129))).toMatch(/at most 128/);
  });

  it('says what a guest would leave behind, and nothing for a saved account', () => {
    expect(leftBehind({ username: null, tickets: 1, points: 10 })).toBe('1 ticket and 10 points');
    expect(leftBehind({ username: null, tickets: 2, points: 0 }, true)).toBe('2 tickets and 1 held place');
    expect(leftBehind({ username: null, tickets: 0, points: 0 })).toBeNull();
    expect(leftBehind({ username: 'sagar', tickets: 3, points: 50 })).toBeNull();
  });
});

describe('profile store: accounts', () => {
  // a pretend server with two people: the guest on this device, and a saved account
  function fakeApi() {
    const people = {
      guest: { user_id: 'g1', name: 'Guest', points: 10, tickets: 1, username: null },
      saved: { user_id: 'a1', name: 'Sagar', points: 160, tickets: 2, username: 'sagar_7' },
    };
    let current = 'guest';
    let ended = null;
    const sent = [];
    return {
      sent,
      people,
      endLogin: () => {
        ended = 'sagar_7';
      },
      setName: noop,
      markAccount: (u) => sent.push(`mark ${u}`),
      takeEnded: () => {
        const e = ended;
        ended = null;
        return e;
      },
      signOut: async () => {
        current = 'fresh';
        people.fresh = { user_id: 'g2', name: 'Guest', points: 0, tickets: 0, username: null };
      },
      signIn: async (username, password, beforeSwitch) => {
        sent.push(`sign in ${username}`);
        if (username.toLowerCase() !== 'sagar_7' || password !== 'right password') throw new ApiError(401, 'Wrong username or password');
        await beforeSwitch?.();
        current = 'saved';
      },
      request: async (method, path, options = {}) => {
        sent.push(`${method} ${path}`);
        if (path === '/me' && method === 'GET') return people[current];
        if (path === '/me' && method === 'PATCH') {
          people[current] = { ...people[current], name: options.body.name };
          return people[current];
        }
        if (path === '/auth/account') {
          if (options.body.username.toLowerCase() === 'taken') throw new ApiError(409, 'That username is taken. Try another.');
          people[current] = { ...people[current], username: options.body.username };
          return people[current];
        }
        throw new Error(`unexpected ${method} ${path}`);
      },
    };
  }

  it('saves the guest as an account: same user, same tickets and points', async () => {
    const api = fakeApi();
    const store = createProfileStore({ api, storage: memoryStorage() });
    await store.load();
    expect(await store.saveAccount(' sagar_7 ', 'right password')).toBe(true);
    expect(store.getState()).toMatchObject({ userId: 'g1', username: 'sagar_7', points: 10, tickets: 1 });
    expect(api.sent).toContain('mark sagar_7');
    expect(store.getState().message.text).toMatch(/Sign in as sagar_7 on any device/);
  });

  it('checks the rules before sending, and shows the server refusal for a taken name', async () => {
    const api = fakeApi();
    const store = createProfileStore({ api, storage: memoryStorage() });
    expect(await store.saveAccount('ab', 'right password')).toBe(false);
    expect(await store.saveAccount('fine_name', 'short')).toBe(false);
    expect(api.sent.filter((s) => s.includes('/auth/account'))).toHaveLength(0);
    expect(await store.saveAccount('TAKEN', 'right password')).toBe(false);
    expect(store.getState().message.text).toBe('That username is taken. Try another.');
  });

  it('signs in: the saved account comes back and the old guest is forgotten on this device', async () => {
    const storage = memoryStorage();
    storage.setItem(HOLD_KEY, JSON.stringify({ id: 'h1' }));
    const api = fakeApi();
    const store = createProfileStore({ api, storage });
    await store.load();
    let forgot = 0;
    store.onSignOut(() => {
      forgot += 1;
    });
    let left = false;
    expect(await store.signIn('SAGAR_7', 'right password', async () => {
      left = true;
    })).toBe(true);
    expect(left).toBe(true);
    expect(store.getState()).toMatchObject({ userId: 'a1', name: 'Sagar', username: 'sagar_7', points: 160, tickets: 2 });
    expect(storage.getItem(HOLD_KEY)).toBeNull();
    expect(forgot).toBe(1);
    expect(store.getState().message.text).toMatch(/Signed in as sagar_7/);
  });

  it('a wrong sign-in changes nothing and leaves no room', async () => {
    const storage = memoryStorage();
    storage.setItem(HOLD_KEY, JSON.stringify({ id: 'h1' }));
    const store = createProfileStore({ api: fakeApi(), storage });
    await store.load();
    let left = false;
    expect(await store.signIn('sagar_7', 'wrong', async () => {
      left = true;
    })).toBe(false);
    expect(left).toBe(false);
    expect(store.getState()).toMatchObject({ userId: 'g1', message: { text: 'Wrong username or password' } });
    expect(storage.getItem(HOLD_KEY)).not.toBeNull();
  });

  it('signing out of an account says how to get back in', async () => {
    const api = fakeApi();
    const store = createProfileStore({ api, storage: memoryStorage() });
    await store.signIn('sagar_7', 'right password');
    await store.signOut();
    expect(store.getState()).toMatchObject({ userId: 'g2', username: null });
    expect(store.getState().message.text).toMatch(/Signed out of sagar_7/);
  });

  it('says so when a saved login ran out and the app carried on as a guest', async () => {
    const api = fakeApi();
    const store = createProfileStore({ api, storage: memoryStorage() });
    api.endLogin();
    await store.load();
    expect(store.getState().message.text).toMatch(/sign-in as sagar_7 ended/);
  });

  it('asks a guest called "Guest" for a display name once, whether answered or skipped', async () => {
    const storage = memoryStorage();
    const api = fakeApi();
    const store = createProfileStore({ api, storage });
    await store.load();
    expect(store.getState().askName).toBe(true);
    await store.answerName(null); // Skip
    expect(store.getState().askName).toBe(false);
    expect(storage.getItem(NAME_ASKED_KEY)).toBe('g1');
    await store.load();
    expect(store.getState().askName).toBe(false);

    const second = createProfileStore({ api: fakeApi(), storage: memoryStorage() });
    await second.load();
    expect(await second.answerName('  Sagar ')).toBe(true);
    expect(second.getState()).toMatchObject({ name: 'Sagar', askName: false });
  });

  it('never asks a saved account for a name', async () => {
    const api = fakeApi();
    api.people.guest = { ...api.people.guest, username: 'guest_saved' };
    const store = createProfileStore({ api, storage: memoryStorage() });
    await store.load();
    expect(store.getState().askName).toBe(false);
  });
});

describe('api client: signing in', () => {
  function server({ refresh = 'ok' } = {}) {
    let guests = 0;
    const calls = [];
    const fetchImpl = async (url, init) => {
      const path = url.replace('https://api.example/api/v1', '');
      calls.push({ path, body: init.body });
      const later = new Date(Date.now() + 3600000).toISOString();
      if (path === '/auth/login') {
        const { password } = JSON.parse(init.body);
        if (password !== 'right password') return { ok: false, status: 401, headers: { get: () => null }, json: async () => ({ detail: 'Wrong username or password' }) };
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ token: 'acct', user_id: 'a1', expires_at: later, name: 'Sagar', username: 'sagar_7' }) };
      }
      if (path === '/auth/refresh' && refresh === 'ended') return { ok: false, status: 401, headers: { get: () => null }, json: async () => ({ detail: 'Please log in again' }) };
      guests += path === '/auth/guest' ? 1 : 0;
      return { ok: true, status: 201, headers: { get: () => null }, json: async () => ({ token: `t${guests}`, user_id: `u${guests}`, expires_at: later }) };
    };
    return { fetchImpl, calls };
  }

  it('keeps the account login, marked with its username, in place of the guest', async () => {
    const storage = memoryStorage();
    const { fetchImpl } = server();
    const client = createApiClient({ baseUrl: 'https://api.example', fetchImpl, storage });
    await client.session(); // a guest first, as every visitor
    let before = null;
    await client.signIn('sagar_7', 'right password', async () => {
      before = (await client.session()).userId; // still the guest while leaving a room
    });
    expect(before).toBe('u1');
    const saved = JSON.parse(storage.getItem(SESSION_KEY));
    expect(saved).toMatchObject({ userId: 'a1', token: 'acct', username: 'sagar_7' });
    expect(JSON.stringify(saved)).not.toContain('right password');
  });

  it('a wrong password keeps the guest login', async () => {
    const storage = memoryStorage();
    const client = createApiClient({ baseUrl: 'https://api.example', fetchImpl: server().fetchImpl, storage });
    await client.session();
    await expect(client.signIn('sagar_7', 'nope')).rejects.toMatchObject({ status: 401, detail: 'Wrong username or password' });
    expect(JSON.parse(storage.getItem(SESSION_KEY)).userId).toBe('u1');
  });

  it('marks a saved guest as an account, and notices when that login runs out', async () => {
    const storage = memoryStorage();
    let clock = Date.now();
    const client = createApiClient({ baseUrl: 'https://api.example', fetchImpl: server({ refresh: 'ended' }).fetchImpl, storage, now: () => clock });
    await client.session();
    client.markAccount('sagar_7');
    expect(JSON.parse(storage.getItem(SESSION_KEY)).username).toBe('sagar_7');
    clock += 55 * 60 * 1000; // nearly expired: the renewal is refused, so a new guest is made
    const fresh = await client.session();
    expect(fresh).toMatchObject({ userId: 'u2', username: null });
    expect(client.takeEnded()).toBe('sagar_7');
    expect(client.takeEnded()).toBeNull();
  });
});

describe('account screens', () => {
  it('sign in warns a guest about what it would leave behind, and offers to save first', () => {
    const html = draw(AccountForm, { mode: 'signin', leaving: '1 ticket and 10 points', busy: null, onSubmit: noop, onMode: noop, onCancel: noop });
    expect(html).toContain('Signing in leaves this guest behind, with its 1 ticket and 10 points');
    expect(html).toContain('Save my tickets first');
    expect(html).toContain('current-password');
  });

  it('says plainly what is not included', () => {
    for (const mode of ['signin', 'create']) {
      const html = draw(AccountForm, { mode, busy: null, onSubmit: noop, onMode: noop, onCancel: noop });
      expect(html).toContain('no password reset');
      expect(html).toContain('no Google sign-in');
      expect(html).toContain('no email check');
    }
    expect(NOT_INCLUDED).toMatch(/cannot be recovered/);
  });

  it('creating an account explains that everything stays', () => {
    const html = draw(AccountForm, { mode: 'create', busy: null, onSubmit: noop, onMode: noop, onCancel: noop });
    expect(html).toContain('stay exactly as they are');
    expect(html).toContain('new-password');
    expect(html).toContain('Save my tickets');
  });

  it('a guest signing out is warned that nothing can be recovered, and offered Save my tickets', () => {
    const html = draw(GuestSignOut, { leaving: '1 ticket and 10 points', busy: false, onSave: noop, onSignOut: noop, onCancel: noop });
    expect(html).toContain('You are a guest');
    expect(html).toContain('this guest and its 1 ticket and 10 points cannot be recovered');
    expect(html).toContain('Save my tickets');
    expect(html).toContain('Sign out anyway');
  });

  it('keeps the host warning for a room', () => {
    expect(draw(RoomSignOut, { room: { code: 'ABC123', isHost: true }, busy: false, onConfirm: noop, onCancel: noop })).toContain('You are the host of room ABC123');
    expect(draw(AccountForm, { mode: 'signin', room: { code: 'ABC123', isHost: true }, busy: null, onSubmit: noop, onMode: noop, onCancel: noop })).toContain('passes the host role');
  });

  it('asks for a display name with Skip', () => {
    const html = draw(NameForm, { busy: false, onSave: noop, onSkip: noop, onSignIn: noop });
    expect(html).toContain('Display name');
    expect(html).toContain('Skip');
    expect(html).toContain('sign in');
  });
});
