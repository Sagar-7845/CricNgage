// Who you are in a room: no login, just a nickname, the team you back and a random id that
// stays on this device. Storage is injectable for tests.

export const IDENTITY_KEY = 'cricngage.player';
export const NICKNAME_MAX = 20;

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function randomId(rng = Math.random) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = 'p';
  for (let i = 0; i < 15; i++) id += chars[Math.floor(rng() * chars.length)];
  return id;
}

export function cleanNickname(input) {
  return String(input ?? '').replace(/\s+/g, ' ').trim().slice(0, NICKNAME_MAX);
}

/** The saved identity, creating the persistent id on first use. */
export function loadIdentity(storage = defaultStorage(), rng = Math.random) {
  let saved = null;
  try {
    saved = JSON.parse(storage?.getItem(IDENTITY_KEY) ?? 'null');
  } catch {
    saved = null;
  }
  const id = typeof saved?.id === 'string' && saved.id ? saved.id : randomId(rng);
  const identity = { id, nickname: cleanNickname(saved?.nickname) };
  if (!saved || saved.id !== id) saveIdentity(identity, storage);
  return identity;
}

export function saveIdentity(identity, storage = defaultStorage()) {
  try {
    storage?.setItem(IDENTITY_KEY, JSON.stringify({ id: identity.id, nickname: identity.nickname }));
  } catch {
    // remembering is best effort
  }
}
