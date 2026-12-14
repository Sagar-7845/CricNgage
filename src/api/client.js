// A small client for the CricNgage server. It logs you in as a guest, keeps the token, and sends
// it with each request. No React here; `fetch`, storage and the clock are passed in for tests.
//
// Where the token is kept: localStorage, so a refresh of the page does not lose your bookings.
// The trade-off: any script running on this page could read it. That is acceptable here because
// the token is short-lived, only identifies a guest, and no money or personal data is behind it.
// It is stored together with the server it came from, and is only ever sent to that server.

export const SESSION_KEY = 'cricngage.api-session';
const RENEW_WITHIN_MS = 10 * 60 * 1000; // swap the token for a new one when less than this is left
const TIMEOUT_MS = 10000;

/** Every failure is one of these. `status` 0 means the server could not be reached. */
export class ApiError extends Error {
  constructor(status, detail) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

/** A new Idempotency-Key: send the same one again when retrying the same request. */
export const newKey = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export function createApiClient({ baseUrl, fetchImpl = (...a) => globalThis.fetch(...a), storage = globalThis.localStorage, now = Date.now }) {
  const root = `${baseUrl}/api/v1`;
  let skew = 0; // server time minus this device's time
  let loggingIn = null; // one login at a time, or two requests would create two guests
  let memory = null; // used when storage is blocked (private browsing)
  let guestName = 'Guest';

  function load() {
    try {
      const saved = JSON.parse(storage.getItem(SESSION_KEY));
      if (saved?.token && saved.server === baseUrl) return saved;
    } catch {
      // fall through to the copy in memory
    }
    return memory;
  }

  function save(session) {
    memory = session;
    try {
      if (session) storage.setItem(SESSION_KEY, JSON.stringify(session));
      else storage.removeItem(SESSION_KEY);
    } catch {
      // storage is blocked: the copy in memory lasts until the page closes
    }
  }

  /** One HTTP request. Returns the JSON body, or throws ApiError. */
  async function send(method, path, { body, token, key, headers: extra, timeout = TIMEOUT_MS } = {}) {
    const headers = { ...extra };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    if (key) headers['Idempotency-Key'] = key;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeout);
    let response;
    try {
      response = await fetchImpl(`${root}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: abort.signal });
    } catch {
      throw new ApiError(0, 'Could not reach the server');
    } finally {
      clearTimeout(timer);
    }
    const sentAt = Date.parse(response.headers?.get?.('Date') ?? '');
    // the header is cut to whole seconds: assume the latest, so a countdown never shows too much time
    if (!Number.isNaN(sentAt)) skew = sentAt + 999 - now();
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = typeof data?.detail === 'string' ? data.detail : 'The server did not accept that';
      throw new ApiError(response.status, detail);
    }
    return data;
  }

  async function newSession() {
    let session = load();
    const left = session ? Date.parse(session.expiresAt) - (now() + skew) : 0;
    let reply = null;
    if (session && left > 0) {
      // still valid but nearly over: renew it, so you stay the same person
      reply = await send('POST', '/auth/refresh', { token: session.token }).catch((e) => {
        if (e.status === 401) return null;
        throw e;
      });
    }
    // a saved account's login ran out: carry on as a guest, and remember to say so
    if (!reply && session?.username) ended = session.username;
    const username = reply ? (session?.username ?? null) : null;
    reply ??= await send('POST', '/auth/guest', { body: { name: guestName } });
    session = { server: baseUrl, token: reply.token, userId: reply.user_id, expiresAt: reply.expires_at, username };
    save(session);
    return session;
  }

  let ended = null; // the username whose login ran out, until someone asks

  /**
   * Sign in to a saved account. On success this login replaces the guest's. Throws ApiError.
   * `beforeSwitch` runs once the password is accepted but while the old login is still in use,
   * for example to leave a room as the old guest.
   */
  async function signIn(username, password, beforeSwitch) {
    if (loggingIn) await loggingIn.catch(() => null);
    const reply = await send('POST', '/auth/login', { body: { username, password } });
    await beforeSwitch?.();
    save({ server: baseUrl, token: reply.token, userId: reply.user_id, expiresAt: reply.expires_at, username: reply.username });
    ended = null;
    return reply;
  }

  /** The current login now belongs to a saved account (same user, same token). */
  function markAccount(username) {
    const current = load();
    if (current) save({ ...current, username });
  }

  /** The current login, creating or renewing it only when needed. */
  function session() {
    const current = load();
    if (current && Date.parse(current.expiresAt) - (now() + skew) > RENEW_WITHIN_MS) return Promise.resolve(current);
    loggingIn ??= newSession().finally(() => {
      loggingIn = null;
    });
    return loggingIn;
  }

  /** A logged-in request. If the server no longer accepts the token, log in again and retry once. */
  async function request(method, path, options = {}) {
    const used = await session();
    try {
      return await send(method, path, { ...options, token: used.token });
    } catch (e) {
      if (e.status !== 401) throw e;
      if (load()?.token === used.token) {
        if (used.username) ended = used.username;
        save(null);
      }
      const fresh = await session();
      return send(method, path, { ...options, token: fresh.token });
    }
  }

  /** Forget this guest and log in as a brand new one. The old guest's token is simply dropped. */
  async function signOut() {
    if (loggingIn) await loggingIn.catch(() => null); // let a login already on its way finish first
    save(null);
    return session();
  }

  return {
    request,
    session,
    signOut,
    signIn,
    markAccount,
    /** The saved account whose login ran out since the last ask, or null. */
    takeEnded: () => {
      const name = ended;
      ended = null;
      return name;
    },
    /** A request without a login: the wake-up ping, and the pages that use their own key. */
    open: send,
    setName: (name) => {
      guestName = String(name ?? '').trim().slice(0, 20) || 'Guest';
    },
    /** The time by the server's clock (from the Date header of its replies). */
    serverNow: () => now() + skew,
  };
}
