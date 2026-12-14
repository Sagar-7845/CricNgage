// Everything that talks to the Realtime Database for a room. Thin on purpose: the rules live
// in the pure modules next to it. Layout under rooms/{CODE}:
//   meta { hostId, matchId, createdAt }      replay { position, speed, playing, at }
//   members/{id} { nickname, team, joinedAt }   presence/{id} true (removed when you disconnect)
//   scores/{id}/{key} { points, source, label, at }
//   chat/{key} { kind, pid, nickname, team, text, label, ts }
//   calls/{overId}/{id} { runs?, wicket?, boundary? }
//   reviews/{id} { startedAt, lockAt, ...the review, calls/{pid} { hash, at }, reveals/{pid} { choice, salt } }   (DRS Call)
//   taps/{ballKey}/{pid} server time     ("Review taken!" button)
//   challenges/{id} { ...see roomChallenge.js, picks/{k}/commits|reveals/{id} }
import {
  get, limitToLast, onDisconnect, onValue, orderByChild, push, query, ref, remove, runTransaction, serverTimestamp, set, update,
} from 'firebase/database';
import { generateCode } from './code.js';
import { KEEP_MESSAGES } from './chat.js';
import { applyAction } from './roomChallenge.js';

export const MATCH_ID = 'ipl-1529276';
const at = (db, code, path = '') => ref(db, `rooms/${code}${path ? `/${path}` : ''}`);

/** Server time minus this device's time, kept up to date. Returns an unsubscribe. */
export function watchServerOffset(db, onOffset) {
  return onValue(ref(db, '.info/serverTimeOffset'), (s) => onOffset(Number(s.val()) || 0));
}

/** Is this client connected to the database right now? (Firebase's own `.info/connected`.) */
export function watchConnected(db, onConnected) {
  return onValue(ref(db, '.info/connected'), (s) => onConnected(s.val() === true));
}

/** Create a room with a fresh code, with you as host. */
export async function createRoom(db, identity, team, rng = Math.random) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = generateCode(rng);
    const result = await runTransaction(at(db, code, 'meta'), (cur) => (cur === null ? { hostId: identity.id, matchId: MATCH_ID, createdAt: Date.now() } : undefined));
    if (result.committed) {
      await set(at(db, code, 'replay'), { position: 0, speed: 1, playing: false, at: serverTimestamp() });
      await joinRoom(db, code, identity, team);
      return code;
    }
  }
  throw new Error('Could not find a free room code. Try again.');
}

/** Join an existing room (or return to it). Throws 'not-found' if there is no such room. */
export async function joinRoom(db, code, identity, team) {
  const meta = await get(at(db, code, 'meta'));
  if (!meta.exists()) throw new Error('not-found');
  const mine = at(db, code, `members/${identity.id}`);
  const existing = await get(mine);
  await set(mine, { nickname: identity.nickname, team, joinedAt: existing.exists() ? existing.val().joinedAt : serverTimestamp() });
  return meta.val();
}

/** Mark yourself present, and not present when the connection drops. Returns an unsubscribe. */
export function keepPresence(db, code, id) {
  const presence = at(db, code, `presence/${id}`);
  return onValue(ref(db, '.info/connected'), (s) => {
    if (s.val() !== true) return;
    onDisconnect(presence).remove();
    set(presence, true);
  });
}

export async function leaveRoom(db, code, id) {
  await remove(at(db, code, `presence/${id}`));
}

/** Listen to a whole room. `on` has one handler per part; returns an unsubscribe for all. */
export function subscribeRoom(db, code, on) {
  const listen = (path, key, q) => onValue(q ?? at(db, code, path), (s) => on[key]?.(s.val()), (err) => on.error?.(err));
  const offs = [
    listen('meta', 'meta'),
    listen('replay', 'replay'),
    listen('members', 'members'),
    listen('presence', 'presence'),
    listen('scores', 'scores'),
    listen('calls', 'calls'),
    listen('reviews', 'reviews'),
    listen('taps', 'taps'),
    listen('challenges', 'challenges'),
    listen('chat', 'chat', query(at(db, code, 'chat'), orderByChild('ts'), limitToLast(KEEP_MESSAGES))),
  ];
  return () => offs.forEach((off) => off());
}

export const writeReplay = (db, code, state) =>
  set(at(db, code, 'replay'), { position: state.position, speed: state.speed, playing: state.playing, at: serverTimestamp() });

/** Where the server's copy of this room is (only when a server is set). The first write wins. */
export const linkServerRoom = (db, code, id) => runTransaction(at(db, code, 'meta/serverRoom'), (cur) => cur ?? id);

/** Take over as host, but only if `from` is still the host. */
export const claimHost = (db, code, from, me) =>
  runTransaction(at(db, code, 'meta/hostId'), (cur) => (cur === from ? me : undefined));

export const sendChat = (db, code, msg) => push(at(db, code, 'chat'), { ...msg, ts: serverTimestamp() });

/** A system card with a fixed key, so every phone posting it writes the same one. */
export const postCard = (db, code, key, card) =>
  runTransaction(at(db, code, `chat/${key}`), (cur) => (cur === null ? { kind: 'system', ...card } : undefined));

/** One award per key: repeating it changes nothing. */
export const award = (db, code, id, key, a) =>
  runTransaction(at(db, code, `scores/${id}/${key}`), (cur) => (cur === null ? a : undefined));

export const writeCalls = (db, code, overId, id, calls) => set(at(db, code, `calls/${overId}/${id}`), calls);

// ----- DRS Call: real-time locking -----
// The host starts a review by writing `startedAt` as the server's timestamp, then `lockAt` as that
// timestamp plus 20 seconds (the database rules check both). Calls are written as a hash while the
// window is open (the rules reject a write after the lock) and revealed after it, so nobody sees
// another player's call early.

export const REVIEW_MS = 20000;

export async function startReview(db, code, id, meta) {
  const node = at(db, code, `reviews/${id}`);
  if ((await get(node)).exists()) return;
  await set(node, { ...meta, startedAt: serverTimestamp() });
  const started = await get(at(db, code, `reviews/${id}/startedAt`));
  await set(at(db, code, `reviews/${id}/lockAt`), Number(started.val()) + REVIEW_MS);
}

export const commitReviewCall = (db, code, id, me, hash) => set(at(db, code, `reviews/${id}/calls/${me}`), { hash, at: serverTimestamp() });
export const clearReviewCall = (db, code, id, me) => remove(at(db, code, `reviews/${id}/calls/${me}`));
export const revealReviewCall = (db, code, id, me, reveal) => set(at(db, code, `reviews/${id}/reveals/${me}`), reveal);

/** A tap on "Review taken!" for the latest ball. */
export const tapReview = (db, code, ballKey, me) => set(at(db, code, `taps/${ballKey}/${me}`), serverTimestamp());

// ----- two-player Challenge -----

export const proposeChallenge = (db, code, ch) => set(at(db, code, `challenges/${ch.id}`), ch);

export const challengeId = (db, code) => push(at(db, code, 'challenges')).key;

/** Apply a negotiation step atomically. Aborts (and resolves committed: false) if it is not allowed. */
export const actOnChallenge = (db, code, id, action, actorId) =>
  runTransaction(at(db, code, `challenges/${id}`), (cur) => (cur === null ? cur : applyAction(cur, action, actorId) ?? undefined));

const ball = (code, cid, k) => `challenges/${cid}/picks/${k}`;
export const commitPick = (db, code, cid, k, id, hash) => set(at(db, code, `${ball(code, cid, k)}/commits/${id}`), hash);
export const revealPick = (db, code, cid, k, id, reveal) => set(at(db, code, `${ball(code, cid, k)}/reveals/${id}`), reveal);
export const markTakeover = (db, code, cid, id) => update(at(db, code, `challenges/${cid}/takeover`), { [id]: true });

/** A running total with a fixed key (Star Picks): the same player writes it again as it grows. */
export const setAward = (db, code, id, key, a) => set(at(db, code, `scores/${id}/${key}`), a);
