import { describe, expect, it } from 'vitest';
import { ApiError, SESSION_KEY, createApiClient, newKey } from './client.js';
import { cleanUrl } from './config.js';

const BASE = 'https://api.test';
const START = Date.parse('2027-01-01T10:00:00Z');
const HOUR = 3600 * 1000;

function memoryStorage() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k), data };
}

/** A pretend server: records every request and answers from `handle`. */
function setup(handle = () => null) {
  const clock = { now: START };
  const sent = [];
  let guests = 0;
  const reply = (status, body, headers = {}) => ({ ok: status < 300, status, headers: { get: (h) => headers[h] ?? null }, json: async () => body });
  const login = () => ({ user_id: `u${guests}`, token: `token-${++guests}`, expires_at: new Date(clock.now + HOUR).toISOString() });
  const fetchImpl = async (url, init) => {
    const call = { path: url.replace(`${BASE}/api/v1`, ''), ...init };
    sent.push(call);
    const custom = handle(call, sent);
    if (custom) return reply(...custom);
    if (call.path === '/auth/guest' || call.path === '/auth/refresh') return reply(200, login());
    return reply(200, { ok: true });
  };
  const storage = memoryStorage();
  const make = () => createApiClient({ baseUrl: BASE, fetchImpl, storage, now: () => clock.now });
  return { client: make(), make, sent, storage, clock, paths: () => sent.map((c) => c.path) };
}

describe('API client', () => {
  it('logs in once as a guest and sends the token with each request', async () => {
    const { client, sent, paths } = setup();
    client.setName('  Sam  ');
    await client.request('GET', '/events');
    await client.request('GET', '/bookings/me');
    expect(paths()).toEqual(['/auth/guest', '/events', '/bookings/me']);
    expect(JSON.parse(sent[0].body)).toEqual({ name: 'Sam' });
    expect(sent[0].headers.Authorization).toBeUndefined();
    expect(sent[2].headers.Authorization).toBe('Bearer token-1');
  });

  it('creates only one guest when several requests start together', async () => {
    const { client, paths } = setup();
    await Promise.all([client.request('GET', '/a'), client.request('GET', '/b'), client.request('GET', '/c')]);
    expect(paths().filter((p) => p === '/auth/guest')).toHaveLength(1);
  });

  it('keeps the login across a page refresh, and only for the same server', async () => {
    const { client, make, paths, storage } = setup();
    await client.request('GET', '/a');
    await make().request('GET', '/b');
    expect(paths()).toEqual(['/auth/guest', '/a', '/b']);
    const saved = JSON.parse(storage.getItem(SESSION_KEY));
    storage.setItem(SESSION_KEY, JSON.stringify({ ...saved, server: 'https://somewhere-else.test' }));
    await make().request('GET', '/c');
    expect(paths().slice(3)).toEqual(['/auth/guest', '/c']); // the other server's token is not sent here
  });

  it('renews the token shortly before it runs out, and starts again once it has', async () => {
    const { client, clock, paths } = setup();
    await client.request('GET', '/a');
    clock.now += HOUR - 5 * 60 * 1000;
    await client.request('GET', '/b');
    clock.now += 2 * HOUR;
    await client.request('GET', '/c');
    expect(paths()).toEqual(['/auth/guest', '/a', '/auth/refresh', '/b', '/auth/guest', '/c']);
  });

  it('logs in again and retries once when the server refuses the token', async () => {
    let refused = false;
    const { client, sent, paths } = setup((call) => {
      if (call.path !== '/a' || refused) return null;
      refused = true;
      return [401, { detail: 'Not logged in' }];
    });
    await client.request('GET', '/a');
    expect(paths()).toEqual(['/auth/guest', '/a', '/auth/guest', '/a']);
    expect(sent[3].headers.Authorization).toBe('Bearer token-2');
  });

  it('sends the body and the Idempotency-Key', async () => {
    const { client, sent } = setup();
    await client.request('POST', '/tiers/t/holds', { body: { quantity: 2 }, key: 'k-1' });
    expect(sent[1].headers).toMatchObject({ 'Idempotency-Key': 'k-1', 'Content-Type': 'application/json' });
    expect(JSON.parse(sent[1].body)).toEqual({ quantity: 2 });
    expect(newKey()).not.toBe(newKey());
  });

  it('turns a server error into an ApiError with its message, and a network failure into status 0', async () => {
    const { client } = setup((call) => (call.path === '/x' ? [409, { detail: 'Not enough places left' }] : null));
    await expect(client.request('GET', '/x')).rejects.toMatchObject({ status: 409, detail: 'Not enough places left' });
    const offline = createApiClient({ baseUrl: BASE, storage: memoryStorage(), fetchImpl: async () => { throw new TypeError('offline'); } });
    await expect(offline.request('GET', '/x')).rejects.toBeInstanceOf(ApiError);
    await expect(offline.request('GET', '/x')).rejects.toMatchObject({ status: 0 });
  });

  it('works when storage is blocked', async () => {
    const blocked = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => {} };
    let logins = 0;
    const client = createApiClient({
      baseUrl: BASE,
      storage: blocked,
      now: () => START,
      fetchImpl: async (url) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => (url.endsWith('/auth/guest') ? (logins++, { token: 't', user_id: 'u', expires_at: new Date(START + HOUR).toISOString() }) : {}) }),
    });
    await client.request('GET', '/a');
    await client.request('GET', '/b');
    expect(logins).toBe(1);
  });

  it("follows the server's clock", async () => {
    const { client } = setup((call) => (call.path === '/a' ? [200, {}, { Date: new Date(START + 90000).toUTCString() }] : null));
    await client.request('GET', '/a');
    expect(client.serverNow()).toBe(START + 90999);
  });

  it('can ask without logging in, with its own headers', async () => {
    const { client, sent, paths } = setup();
    await client.open('GET', '/ping', { headers: { 'X-Ops-Key': 'k' } });
    expect(paths()).toEqual(['/ping']); // no guest was created
    expect(sent[0].headers).toEqual({ 'X-Ops-Key': 'k' });
  });

  it('trims the address setting', () => {
    expect(cleanUrl(' https://api.test// ')).toBe('https://api.test');
    expect(cleanUrl(undefined)).toBe('');
  });
});
