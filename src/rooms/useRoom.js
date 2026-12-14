// React glue for one room: subscribes to the database, keeps the shared replay feed in step,
// handles host hand-over and exposes the room's state and actions. No game rules in here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoomFeed } from '../match/currentMatch.js';
import { useMatchFeed } from '../hooks/useMatchFeed.js';
import { ballLabel, checkRate, prepareMessage, systemCards, visibleMessages } from './chat.js';
import { getRoomsDb } from './firebase.js';
import { groupByTeam, memberList, shouldClaimHost } from './members.js';
import * as api from './roomApi.js';
import { SERVER_FEATURES, mergeScores, nextHostRefs, tallyFromServer } from './serverCalls.js';
import { useServerCalls } from './useServerCalls.js';
import { aggregate, awardKey } from './scores.js';
import { getFx } from '../fx/fx.js';
import { createOutbox, enqueue, expiredNote, flush } from '../net/outbox.js';
import { setNotice, setRoomConnected } from '../net/netStore.js';

const HOST_GRACE_MS = 4000;
const CARD_FRESH_MS = 15000;
const LOW_DATA_SYNC_MS = 60000;
const HAND_OVER_MS = 3000; // leaving never waits longer than this for a slow server

export function useRoom({ code, identity, team }) {
  const db = getRoomsDb();
  const me = identity.id;
  const [room, setRoom] = useState({ status: 'connecting', meta: null, members: {}, presence: {}, scores: {}, chat: {}, calls: {}, reviews: {}, taps: {}, challenges: {}, error: null });
  const offset = useRef(0);
  const lastSent = useRef(0);
  const lastReplay = useRef(null);
  const [feed] = useState(() => createRoomFeed({ serverNow: () => Date.now() + offset.current, write: (s) => api.writeReplay(db, code, s) }));
  const { events } = useMatchFeed(feed);

  // Offline queue: while the link is down, chat, reactions and calls wait here and go out in order.
  const connected = useRef(true);
  const outbox = useRef(createOutbox());
  const submit = useCallback((item) => {
    if (connected.current) return item.run().catch(() => {});
    outbox.current = enqueue(outbox.current, item);
    return Promise.resolve();
  }, []);
  const drain = useCallback(async () => {
    if (outbox.current.length === 0) return;
    const { rest, expired } = await flush(outbox.current, Date.now());
    outbox.current = rest;
    const note = expiredNote(expired);
    if (note) setNotice(note);
  }, [feed]);

  // Subscribe to the room.
  useEffect(() => {
    const patch = (key) => (value) => setRoom((r) => ({ ...r, [key]: value ?? (key === 'meta' ? null : {}) }));
    const offs = [
      api.watchConnected(db, (ok) => {
        connected.current = ok;
        setRoomConnected(ok);
        if (ok) drain();
      }),
      api.watchServerOffset(db, (o) => {
        offset.current = o;
        feed.setReplay(lastReplay.current);
      }),
      api.keepPresence(db, code, me),
      api.subscribeRoom(db, code, {
        meta: (m) => setRoom((r) => ({ ...r, meta: m, status: m ? 'ready' : 'not-found' })),
        replay: (v) => {
          lastReplay.current = v;
          feed.setReplay(v);
        },
        members: patch('members'),
        presence: patch('presence'),
        scores: patch('scores'),
        chat: patch('chat'),
        calls: patch('calls'),
        reviews: patch('reviews'),
        taps: patch('taps'),
        challenges: patch('challenges'),
        error: (err) => setRoom((r) => ({ ...r, status: 'error', error: err?.message ?? 'Could not reach the room.' })),
      }),
    ];
    // A refresh keeps you in the room: write your member entry again.
    api.joinRoom(db, code, identity, team).catch(() => {});
    return () => {
      offs.forEach((off) => (typeof off === 'function' ? off() : null));
      setRoomConnected(null);
      feed.dispose();
    };
  }, [db, code, me, identity, team, feed, drain]);

  const members = useMemo(() => memberList(room.members, room.presence), [room.members, room.presence]);
  const hostId = room.meta?.hostId ?? null;
  const isHost = hostId === me;
  const teams = feed.info.teams;
  const groups = useMemo(() => groupByTeam(members, teams), [members, teams]);
  // With a server set (VITE_API_URL), calls, their settlement and their points go through it;
  // chat, presence and the other games stay on Firebase.
  const publishRoom = useCallback((id) => api.linkServerRoom(db, code, id), [db, code]);
  const server = useServerCalls({ code, me, nickname: identity.nickname, matchId: api.MATCH_ID, feed, events, ready: room.status === 'ready', serverRoom: room.meta?.serverRoom ?? null, isHost, publishRoom });
  const scores = useMemo(() => (server.board ? mergeScores(room.scores, server.board) : room.scores), [room.scores, server.board]);
  const standings = useMemo(() => aggregate(scores, members, teams), [scores, members, teams]);
  const messages = useMemo(() => visibleMessages(room.chat), [room.chat]);

  useEffect(() => feed.setCanControl(isHost), [feed, isHost]);

  // If the host has gone, the member who would take over claims it (after a short grace).
  useEffect(() => {
    if (!hostId || !shouldClaimHost(members, hostId, me)) return undefined;
    const t = setTimeout(() => api.claimHost(db, code, hostId, me).catch(() => {}), HOST_GRACE_MS);
    return () => clearTimeout(t);
  }, [db, code, hostId, members, me]);

  // The host posts a small card for each wicket, six or review as it happens (not for the backlog).
  const seen = useRef(null);
  useEffect(() => {
    if (seen.current === null) {
      seen.current = events.length;
      return;
    }
    const fresh = events.slice(seen.current);
    seen.current = events.length;
    if (!isHost || fresh.length === 0) return;
    for (const c of systemCards(fresh)) {
      const when = feed.emittedAt(c.seq + 1) ?? feed.serverNow();
      if (feed.serverNow() - when > CARD_FRESH_MS) continue;
      api.postCard(db, code, c.key, { tone: c.tone, text: c.text, label: c.label, ts: when }).catch(() => {});
    }
  }, [events, isHost, db, code, feed]);

  const send = useCallback(
    (text, { reaction = false } = {}) => {
      const prepared = reaction ? { ok: true, text } : prepareMessage(text);
      if (!prepared.ok) return prepared;
      const rate = checkRate(lastSent.current, Date.now());
      if (!rate.ok) return { ok: false, reason: 'slow', waitMs: rate.waitMs };
      lastSent.current = Date.now();
      const msg = {
        kind: reaction ? 'reaction' : 'user',
        pid: me,
        nickname: identity.nickname,
        team,
        text: prepared.text,
        label: ballLabel(feed.getSnapshot().events),
      };
      submit({ id: `chat-${Date.now()}`, kind: reaction ? 'reaction' : 'chat', run: () => api.sendChat(db, code, msg) });
      return { ok: true };
    },
    [db, code, me, identity.nickname, team, feed, submit],
  );

  /** Points for this player, once per key, with a small card in the chat. */
  const awardPoints = useCallback(
    (source, ref, points, label, { winnerId = me, card = null } = {}) => {
      if (points <= 0) return;
      if (server.sync && SERVER_FEATURES.includes(source)) return; // the server settles these
      const key = awardKey(source, ref, winnerId);
      api.award(db, code, winnerId, key, { points, source, label, ball: ballLabel(feed.getSnapshot().events), at: feed.serverNow() }).catch(() => {});
      if (card) api.postCard(db, code, `g${key}`, { tone: 'game', text: card, label: ballLabel(feed.getSnapshot().events), ts: feed.serverNow() }).catch(() => {});
    },
    [db, code, me, feed, server.sync],
  );

  /** A running total under one fixed key (Star Picks): written again as it grows. */
  const running = useRef({ at: 0, timer: null });
  const setRunningPoints = useCallback(
    (source, ref, points, label) => {
      if (points <= 0) return;
      const write = () => {
        running.current.at = Date.now();
        api.setAward(db, code, me, awardKey(source, ref, me), { points, source, label, ball: ballLabel(feed.getSnapshot().events), at: feed.serverNow() }).catch(() => {});
      };
      // Low-data: fewer sync updates. The total is written at most once a minute, with the latest value last.
      const wait = getFx().lowData ? LOW_DATA_SYNC_MS - (Date.now() - running.current.at) : 0;
      clearTimeout(running.current.timer);
      if (wait <= 0) write();
      else running.current.timer = setTimeout(write, wait);
    },
    [db, code, me, feed],
  );
  useEffect(() => () => clearTimeout(running.current.timer), []);

  /** A game card in the chat under a fixed key, so a repeat overwrites itself. */
  const postGameCard = useCallback(
    (key, text, ts = feed.serverNow()) => {
      api.postCard(db, code, key, { tone: 'game', text, label: ballLabel(feed.getSnapshot().events), ts }).catch(() => {});
    },
    [db, code, feed],
  );

  const leave = useCallback(async () => {
    if (server.sync) {
      // so the server's questions are still opened and scored after we have gone
      await Promise.race([server.sync.handOver(nextHostRefs(members, me)), new Promise((r) => setTimeout(r, HAND_OVER_MS))]);
    }
    await api.leaveRoom(db, code, me).catch(() => {});
  }, [db, code, me, members, server.sync]);

  return {
    code,
    me,
    team,
    identity,
    feed,
    status: room.status,
    error: room.error,
    members,
    groups,
    hostId,
    isHost,
    standings,
    scores,
    messages,
    send,
    awardPoints,
    setRunningPoints,
    postGameCard,
    createdAt: room.meta?.createdAt ?? null,
    leave,
    calls: room.calls,
    reviews: room.reviews,
    taps: room.taps,
    /** DRS Call (host only starts a review; everyone commits and reveals their own call). */
    reviewApi: {
      start: (id, meta) => api.startReview(db, code, id, meta).catch(() => {}),
      commit: (id, hash) => {
        const started = room.reviews?.[id]?.startedAt;
        const lockAt = typeof started === 'number' ? started - (feed.serverNow() - Date.now()) + api.REVIEW_MS : null;
        return submit({ id: `review-${id}`, kind: 'call', lockAt, run: () => api.commitReviewCall(db, code, id, me, hash) });
      },
      clear: (id) => submit({ id: `review-clear-${id}`, kind: 'clear', run: () => api.clearReviewCall(db, code, id, me) }),
      reveal: (id, reveal) => api.revealReviewCall(db, code, id, me, reveal),
      tap: (ballKey) => api.tapReview(db, code, ballKey, me).catch(() => {}),
    },
    challenges: room.challenges,
    /** Your locked calls; queued while offline, and dropped on reconnect if `lockAt` (server ms) has passed. */
    writeCalls: (overId, calls, lockAt = null) =>
      server.sync ? server.sync.sendNextOver(overId, calls, lockAt) : submit({ id: `call-${overId}`, kind: 'call', lockAt, run: () => api.writeCalls(db, code, overId, me, calls) }),
    // only with a server: locked Milestone calls, and "how many were right" from the server
    writeMilestones: server.sync ? server.sync.sendMilestones : null,
    crowdFor: server.sync ? (entry) => tallyFromServer(server.windows, entry, events) : null,
    challengeApi: {
      newId: () => api.challengeId(db, code),
      propose: (ch) => api.proposeChallenge(db, code, ch),
      act: (id, action) => api.actOnChallenge(db, code, id, action, me),
      commit: (cid, k, hash) => api.commitPick(db, code, cid, k, me, hash),
      reveal: (cid, k, reveal) => api.revealPick(db, code, cid, k, me, reveal),
      revealFor: (cid, k, id, reveal) => api.revealPick(db, code, cid, k, id, reveal),
      takeover: (cid, id) => api.markTakeover(db, code, cid, id),
    },
  };
}
