// The Demo room: a local stand-in for a Firebase room (rooms/useRoom.js) with the same shape, so
// the real room UI (Match, Chat, Leaderboard and Calls tabs, the challenge sheets, the verdict
// pop-ups) runs unchanged. Four bot fans join the reviewer. Nothing here uses Firebase.
// Everything points-related goes through the ledger entries (points/ledger.js): the bots' are
// worked out by demo/bots.js, the reviewer's are written by MatchApp like in a real room.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createDemoFeed } from '../match/currentMatch.js';
import { captainModel, reviewData, simulatedReviews } from '../match/currentMatch.js';
import { useMatchFeed } from '../hooks/useMatchFeed.js';
import { roleFor } from '../match/over.js';
import { ballLabel, checkRate, prepareMessage, systemCards, visibleMessages } from '../rooms/chat.js';
import { groupByTeam } from '../rooms/members.js';
import { applyAction, commitFor, createRoomChallenge, otherPlayer, randomSalt } from '../rooms/roomChallenge.js';
import { aggregate, awardKey } from '../rooms/scores.js';
import { botChallengeClaim, botChat, botReply, botReport, makeBots } from './bots.js';

export const DEMO_ME = 'you';
export const DEMO_CODE = 'DEMO';

const merge = (a = {}, b = {}) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = typeof v === 'object' && v !== null && !Array.isArray(v) && typeof out[k] === 'object' ? { ...out[k], ...v } : v;
  return out;
};

/** The demo feed with the two clock helpers a room feed has (there is no server: the clock is this device's). */
function makeFeed() {
  const f = createDemoFeed();
  return { ...f, serverNow: () => Date.now(), emittedAt: () => null };
}

/**
 * @param {{ team: string, onLeave?: () => void }} opts   the team the reviewer backs
 * @returns a room "session" for MatchApp, plus `demo: true`
 */
export function useDemoRoom({ team }) {
  const [feed] = useState(makeFeed);
  const { events } = useMatchFeed(feed);
  const teams = feed.info.teams;
  const bots = useMemo(() => makeBots(teams), [teams]);
  const identity = useMemo(() => ({ id: DEMO_ME, nickname: 'You' }), []);
  const [simulated, setSimulated] = useState(true);

  // ----- points: the bots' entries come from their report, the reviewer's and any challenge winner's from awards -----
  const report = useMemo(
    () => botReport(events, { info: feed.info, bots, tossData: feed.tossData, milestoneData: feed.milestoneData, overOutcomes: feed.overOutcomes, captainModel, reviewData, overlay: simulatedReviews, simulated }),
    [events, feed, bots, simulated],
  );
  const [awards, setAwards] = useState({}); // { playerId: { entryId: score } }
  const scores = useMemo(() => merge(report.scores, awards), [report.scores, awards]);

  const latest = useRef(events);
  latest.current = events;
  const awardPoints = useCallback(
    (source, ref, points, label, { winnerId = DEMO_ME, card = null } = {}) => {
      if (points <= 0) return;
      const key = awardKey(source, ref, winnerId);
      const ball = ballLabel(latest.current);
      setAwards((a) => (a[winnerId]?.[key] ? a : { ...a, [winnerId]: { ...a[winnerId], [key]: { points: Math.round(points), source, label, ball, at: Date.now() } } }));
      if (card) postCard(`g${key}`, card, 'game');
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const setRunningPoints = useCallback((source, ref, points, label) => {
    if (points <= 0) return;
    const key = awardKey(source, ref, DEMO_ME);
    setAwards((a) => ({ ...a, [DEMO_ME]: { ...a[DEMO_ME], [key]: { points: Math.round(points), source, label, ball: ballLabel(latest.current), at: Date.now() } } }));
  }, []);

  // ----- members -----
  const members = useMemo(
    () => [{ id: DEMO_ME, nickname: 'You', team, joinedAt: 0, online: true }, ...bots.map((b, i) => ({ id: b.id, nickname: b.nickname, team: b.team, joinedAt: i + 1, online: true, bot: true }))],
    [bots, team],
  );
  const groups = useMemo(() => groupByTeam(members, teams), [members, teams]);
  const standings = useMemo(() => aggregate(scores, members, teams), [scores, members, teams]);

  // ----- chat: system cards for what happens, bots chatting about it, the reviewer's own messages -----
  const [chat, setChat] = useState({});
  const lastSent = useRef(0);
  const timers = useRef([]);
  const counter = useRef(0);
  const post = useCallback((key, msg) => setChat((c) => (c[key] ? c : { ...c, [key]: msg })), []);
  function postCard(key, text, tone = 'info', label = ballLabel(latest.current)) {
    post(key, { kind: 'system', tone, text, label, ts: Date.now() });
  }
  const botSay = useCallback(
    (item, label) => {
      const bot = bots.find((b) => b.id === item.botId);
      if (!bot) return;
      const t = setTimeout(() => {
        counter.current += 1;
        post(`b${counter.current}`, { kind: item.kind, pid: bot.id, nickname: bot.nickname, team: bot.team, text: item.text, label, ts: Date.now() });
      }, item.delayMs);
      timers.current.push(t);
    },
    [bots, post],
  );
  const seenEvents = useRef(null);
  useEffect(() => {
    const prev = seenEvents.current;
    seenEvents.current = events.length;
    if (prev === null) return;
    // After a jump only the latest few events are news; otherwise everything since the last look.
    const from = events.length - prev > 12 || events.length < prev ? Math.max(0, events.length - 2) : prev;
    const fresh = events.slice(from);
    for (const c of systemCards(fresh)) postCard(`d${c.key}`, c.text, c.tone, c.label);
    for (let seq = from; seq < events.length; seq++) for (const item of botChat(events, seq, bots, feed.info)) botSay(item, events[seq].label ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  // A welcome from the bots, so the Chat tab is never empty.
  useEffect(() => {
    const t = setTimeout(() => {
      botSay({ botId: bots[0].id, kind: 'user', text: 'Welcome! Let us see who calls it best', delayMs: 0 }, '');
      botSay({ botId: bots[2].id, kind: 'user', text: 'Mumbai fans, you are going down today', delayMs: 1800 }, '');
    }, 600);
    return () => clearTimeout(t);
  }, [bots, botSay]);

  const messages = useMemo(() => visibleMessages(chat), [chat]);
  const send = useCallback(
    (text, { reaction = false } = {}) => {
      const prepared = reaction ? { ok: true, text } : prepareMessage(text);
      if (!prepared.ok) return prepared;
      const rate = checkRate(lastSent.current, Date.now());
      if (!rate.ok) return { ok: false, reason: 'slow', waitMs: rate.waitMs };
      lastSent.current = Date.now();
      counter.current += 1;
      post(`u${counter.current}`, { kind: reaction ? 'reaction' : 'user', pid: DEMO_ME, nickname: 'You', team, text: prepared.text, label: ballLabel(latest.current), ts: Date.now() });
      if (!reaction && counter.current % 2 === 0) botSay(botReply(prepared.text, bots, counter.current), ballLabel(latest.current));
      return { ok: true };
    },
    [post, team, bots, botSay],
  );
  const postGameCard = useCallback((key, text, ts) => post(key, { kind: 'system', tone: 'game', text, label: ballLabel(latest.current), ts: ts ?? Date.now() }), [post]);

  // ----- Next Over Call crowd: the bots' calls plus the reviewer's -----
  const [myCalls, setMyCalls] = useState({});
  const calls = useMemo(() => {
    const out = { ...report.calls };
    for (const [id, mine] of Object.entries(myCalls)) out[id] = { ...out[id], [DEMO_ME]: mine };
    return out;
  }, [report.calls, myCalls]);
  const writeCalls = useCallback((overId, c) => setMyCalls((m) => ({ ...m, [overId]: c })), []);

  // ----- DRS Call: the bots' hashed calls and reveals, merged with the reviewer's own -----
  const [myReviews, setMyReviews] = useState({});
  const reviews = useMemo(() => {
    const out = { ...report.reviews };
    for (const [id, mine] of Object.entries(myReviews)) {
      const bot = out[id] ?? {};
      out[id] = { ...bot, ...mine, calls: { ...bot.calls, ...mine.calls }, reveals: { ...bot.reveals, ...mine.reveals } };
    }
    return out;
  }, [report.reviews, myReviews]);
  const patchReview = (id, fn) => setMyReviews((r) => ({ ...r, [id]: fn(r[id] ?? { calls: {}, reveals: {} }) }));
  const reviewApi = useMemo(
    () => ({
      start: (id, meta) => patchReview(id, (r) => (r.startedAt ? r : { ...r, ...meta, startedAt: Date.now(), lockAt: Date.now() + 20000 })),
      commit: (id, hash) => patchReview(id, (r) => ({ ...r, calls: { ...r.calls, [DEMO_ME]: { hash, at: Date.now() } } })),
      clear: (id) => patchReview(id, (r) => ({ ...r, calls: Object.fromEntries(Object.entries(r.calls).filter(([k]) => k !== DEMO_ME)) })),
      reveal: (id, reveal) => {
        patchReview(id, (r) => ({ ...r, reveals: { ...r.reveals, [DEMO_ME]: reveal } }));
        return Promise.resolve();
      },
      tap: () => {},
    }),
    [],
  );

  // ----- Challenge: a bot sends one; bots answer the reviewer's, and play their side of the duel -----
  const [challenges, setChallenges] = useState({});
  const secrets = useRef({}); // `${cid}:${k}` -> { pick, salt } the bot committed to
  const idCounter = useRef(0);
  const botById = useCallback((id) => bots.find((b) => b.id === id), [bots]);
  const update = useCallback((id, fn) => setChallenges((c) => (c[id] ? { ...c, [id]: fn(c[id]) } : c)), []);
  // Whenever a challenge waits for a bot's answer, the bot gives it after a moment.
  useEffect(() => {
    for (const ch of Object.values(challenges)) {
      const actor = ch.stage === 'proposed' ? ch.to : ch.stage === 'countered' ? ch.from : null;
      if (!actor || !botById(actor) || ch.botAnswered === ch.stage) continue;
      setChallenges((c) => ({ ...c, [ch.id]: { ...c[ch.id], botAnswered: ch.stage } }));
      const t = setTimeout(() => update(ch.id, (cur) => applyAction(cur, { type: 'accept' }, actor) ?? cur), 1600);
      timers.current.push(t);
    }
  }, [challenges, botById, update]);
  const challengeApi = useMemo(
    () => ({
      newId: async () => `dch${(idCounter.current += 1)}`,
      propose: async (ch) => setChallenges((c) => ({ ...c, [ch.id]: ch })),
      act: async (id, action) => update(id, (cur) => applyAction(cur, action, DEMO_ME) ?? cur),
      commit: async (cid, k, hash) => {
        const opp = (() => { const ch = challengesRef.current[cid]; return ch ? otherPlayer(ch, DEMO_ME) : null; })();
        const pick = 1 + Math.floor(Math.random() * 6);
        const salt = randomSalt();
        secrets.current[`${cid}:${k}`] = { pick, salt };
        update(cid, (ch) => ({ ...ch, picks: { ...ch.picks, [k]: { ...ch.picks?.[k], commits: { ...ch.picks?.[k]?.commits, [DEMO_ME]: hash, [opp]: commitFor(pick, salt) } } } }));
      },
      reveal: async (cid, k, reveal) => {
        const s = secrets.current[`${cid}:${k}`];
        const opp = (() => { const ch = challengesRef.current[cid]; return ch ? otherPlayer(ch, DEMO_ME) : null; })();
        update(cid, (ch) => ({ ...ch, picks: { ...ch.picks, [k]: { ...ch.picks?.[k], reveals: { ...ch.picks?.[k]?.reveals, [DEMO_ME]: reveal, ...(s ? { [opp]: { pick: s.pick, salt: s.salt } } : {}) } } } }));
      },
      revealFor: async (cid, k, id, reveal) => update(cid, (ch) => ({ ...ch, picks: { ...ch.picks, [k]: { ...ch.picks?.[k], reveals: { ...ch.picks?.[k]?.reveals, [id]: reveal } } } })),
      takeover: async (cid, id) => update(cid, (ch) => ({ ...ch, takeover: { ...ch.takeover, [id]: true } })),
    }),
    [update],
  );
  const challengesRef = useRef(challenges);
  challengesRef.current = challenges;

  /** One bot sends the reviewer a Challenge about a matchup moment (once). */
  const sent = useRef(false);
  const botChallenge = useCallback(
    (moment) => {
      if (sent.current || !moment || moment.type !== 'matchup') return false;
      const bot = bots.find((b) => b.team !== team);
      if (!bot) return false;
      sent.current = true;
      const id = `dch${(idCounter.current += 1)}`;
      const t = setTimeout(() => {
        setChallenges((c) => ({
          ...c,
          [id]: createRoomChallenge({
            id,
            from: { id: bot.id, nickname: bot.nickname, team: bot.team },
            to: { id: DEMO_ME, nickname: 'You', team },
            moment,
            fromRole: roleFor(bot.team, moment),
            n: botChallengeClaim(moment),
            now: Date.now(),
          }),
        }));
        postCard(`dchallenge-${id}`, `${bot.nickname} challenged you to a duel`, 'game');
      }, 3500);
      timers.current.push(t);
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bots, team],
  );

  const createdAt = useRef(Date.now());
  return {
    demo: true,
    code: DEMO_CODE,
    me: DEMO_ME,
    team,
    identity,
    feed,
    status: 'ready',
    error: null,
    members,
    groups,
    hostId: DEMO_ME,
    isHost: true,
    standings,
    scores,
    messages,
    send,
    awardPoints,
    setRunningPoints,
    postGameCard,
    createdAt: createdAt.current,
    leave: async () => {},
    calls,
    writeCalls,
    reviews,
    taps: {},
    reviewApi,
    challenges,
    challengeApi,
    crowd: report.crowd,
    picks: report.picks,
    bots,
    botChallenge,
    simulated,
    setSimulated,
  };
}
