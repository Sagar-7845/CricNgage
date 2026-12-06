// DRS Call glue: runs the review window over the feed, pauses the replay, holds the reviewed
// ball back until the decision is shown, and (in a room) locks, hides and tallies calls through
// the database. No rules in here: they live in match/drs.js.
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { REVIEW_SECONDS, createDrsState, drsReducer, heldReview, reviewAt, tallyReview, verdictView } from '../match/drs.js';
import { commitFor, randomSalt } from '../rooms/roomChallenge.js';

const FAN_WINDOW_MS = 10000;

/**
 * @param {{ feed, feedEvents, status, session, simulated: boolean, overlay, data, blockedRef, epoch: number, record, team }} input
 *   simulated: the Demo Tour's overlay is on (never true in Live Match)
 */
export function useReviews({ feed, feedEvents, status, session, simulated, overlay, data, blockedRef, epoch, record }) {
  const [drs, dispatch] = useReducer(drsReducer, undefined, createDrsState);
  const find = useCallback((ev, i) => reviewAt(ev, i, { overlay, simulated }), [overlay, simulated]);
  const statusRef = useRef(status);
  statusRef.current = status;
  const cur = drs.current;

  // The reviewed ball stays off the scoreboard until the decision shows.
  const held = useMemo(() => heldReview(feedEvents, find, drs), [feedEvents, find, drs]);
  const events = useMemo(() => (held ? feedEvents.slice(0, held.seq) : feedEvents), [feedEvents, held]);

  // A ball with a review arrives: open the window at the moment it was shown.
  useEffect(() => {
    let now = Date.now();
    if (session) {
      const emitted = feed.emittedAt(feedEvents.length);
      if (emitted !== null) now = emitted - (feed.serverNow() - Date.now());
    }
    const fresh = Date.now() - now < (REVIEW_SECONDS - 2) * 1000;
    dispatch({ type: 'events', events: feedEvents, now, blocked: blockedRef.current, fresh, find, wasPlaying: statusRef.current.playing });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedEvents, find, epoch]);

  // Pause while a review is on. In a room only the host's pause counts, and the shared clock stops for everyone.
  const openId = cur && cur.phase === 'open' ? cur.id : null;
  useEffect(() => {
    if (openId && feed.pause) feed.pause();
  }, [openId, feed]);

  // In a room: the host starts the review in the database (server start time and lock time).
  const node = session && cur ? session.reviews?.[cur.id] : null;
  useEffect(() => {
    if (!session?.isHost || !openId || cur.review.fan) return;
    const r = cur.review;
    session.reviewApi.start(r.id, { seq: r.seq, innings: r.innings, label: r.label, batter: r.batter, bowler: r.bowler, onField: r.onField, reviewedBy: r.reviewedBy });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, session?.isHost]);
  // Everyone's countdown follows the server's start time once it is known, so it matches the lock rule.
  const startedAt = node?.startedAt;
  useEffect(() => {
    if (!session || !openId || typeof startedAt !== 'number') return;
    const local = startedAt - (feed.serverNow() - Date.now());
    if (Math.abs(local - cur.openedAt) > 50) dispatch({ type: 'retime', openedAt: local });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, startedAt]);

  // Calls: in a room each is committed as a hash (hidden), then revealed after the lock.
  const salt = useRef({ id: null, value: '' });
  const choose = useCallback(
    (choice) => {
      if (!cur) return;
      dispatch({ type: 'choose', choice, at: Date.now() });
      if (!session) return;
      if (salt.current.id !== cur.id) salt.current = { id: cur.id, value: randomSalt() };
      if (cur.choice === choice) session.reviewApi.clear(cur.id);
      else session.reviewApi.commit(cur.id, commitFor(choice, salt.current.value));
    },
    [cur, session],
  );
  const lockedId = cur && cur.phase === 'scan' ? cur.id : null;
  const lockedChoice = cur?.choice;
  useEffect(() => {
    if (!session || !lockedId || !lockedChoice || salt.current.id !== lockedId) return undefined;
    const send = (tries) =>
      session.reviewApi.reveal(lockedId, { choice: lockedChoice, salt: salt.current.value }).catch(() => {
        if (tries > 0) setTimeout(() => send(tries - 1), 600); // a hair early against the server clock: try again
      });
    const t = setTimeout(() => send(4), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedId]);

  const expire = useCallback(() => dispatch({ type: 'expire' }), []);
  const reveal = useCallback(() => dispatch({ type: 'reveal', data }), [data]);
  const resume = useRef(false);
  resume.current = Boolean(cur?.wasPlaying);
  const finish = useCallback(() => {
    dispatch({ type: 'finish' });
    if (resume.current && feed.play) feed.play();
  }, [feed]);

  // Points go in the ledger once; in a room the host posts one chat card for the result.
  const awarded = useRef(new Set());
  useEffect(() => {
    for (const h of drs.history) {
      if (awarded.current.has(h.id)) continue;
      awarded.current.add(h.id);
      record('drs', h.review.id, h.points, `DRS Call at ${h.review.label}`);
    }
  }, [drs.history, record]);
  const entry = cur?.phase === 'reveal' ? cur.entry : null;
  const entryId = entry?.id;
  const cardPosted = useRef(new Set());
  useEffect(() => {
    if (!session?.isHost || !entry || entry.void || cardPosted.current.has(entryId)) return undefined;
    cardPosted.current.add(entryId);
    const t = setTimeout(() => {
      const tally = tallyReview(session.reviews?.[entry.review.id], entry.review.outcome, commitFor);
      const verdict = entry.review.final === 'out' ? 'OUT' : 'NOT OUT';
      const crowd = tally.total > 0 ? ` ${tally.right} of ${tally.total} called it right.` : '';
      session.postGameCard(`drs-${entry.review.id}`, `DRS: ${entry.review.batter} is ${verdict}, the decision ${entry.review.outcome === 'stands' ? 'stands' : 'is overturned'}.${crowd}`);
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryId, session?.isHost]);

  /** How many in the room got a settled review right (null in solo). */
  const crowdFor = useCallback(
    (h) => (session ? tallyReview(session.reviews?.[h.review.id], h.review.outcome, commitFor) : null),
    [session],
  );
  const verdicts = useMemo(() => (cur ? [] : drs.history.map((h) => verdictView(h, crowdFor(h)))), [cur, drs.history, crowdFor]);

  // ----- "Review taken!" in a Live Match room: 2 different members within 10 seconds -----
  const lastBall = useMemo(() => {
    for (let i = feedEvents.length - 1; i >= 0; i--) if (feedEvents[i].type === 'ball') return feedEvents[i];
    return null;
  }, [feedEvents]);
  const ballKey = lastBall ? `${lastBall.innings}-${lastBall.seq}` : null;
  const taps = session && ballKey ? session.taps?.[ballKey] ?? {} : {};
  const tapTimes = Object.values(taps).filter((t) => typeof t === 'number');
  const tappedByMe = Boolean(session && taps[session.me]);
  const reportedByFeed = Boolean(lastBall && reviewAt(feedEvents, lastBall.seq, { overlay, simulated }));
  const fanId = lastBall ? `f-${lastBall.innings}-${lastBall.seq}` : null;
  const fanEnough = tapTimes.length >= 2 && Math.max(...tapTimes) - Math.min(...tapTimes) <= FAN_WINDOW_MS;
  const fanStarted = Boolean(fanId && session?.reviews?.[fanId]);
  const fanMeta = lastBall ? { fan: true, seq: lastBall.seq, innings: lastBall.innings, label: lastBall.label, batter: lastBall.batter, bowler: lastBall.bowler } : null;
  useEffect(() => {
    // The host opens it for everyone, once, and only if the feed has not reported a review itself.
    if (session?.isHost && fanEnough && !fanStarted && !reportedByFeed && fanMeta && !cur) session.reviewApi.start(fanId, fanMeta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.isHost, fanEnough, fanStarted, reportedByFeed, fanId, cur]);
  const seenFan = useRef(new Set());
  const reviews = session?.reviews;
  useEffect(() => {
    if (!session || !reviews || cur) return;
    for (const [id, n] of Object.entries(reviews)) {
      if (!n?.fan || typeof n.startedAt !== 'number' || seenFan.current.has(id)) continue;
      seenFan.current.add(id);
      const local = n.startedAt - (feed.serverNow() - Date.now());
      if (Date.now() - local > (REVIEW_SECONDS - 2) * 1000 || blockedRef.current) continue; // already over, or a duel is on
      dispatch({
        type: 'start',
        now: local,
        wasPlaying: statusRef.current.playing,
        review: { id, fan: true, seq: n.seq, innings: n.innings, label: n.label, batter: n.batter, bowler: n.bowler, onField: null, reviewedBy: null, final: null, outcome: null, simulated: false },
      });
      break;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviews, cur]);

  const fan = session && !session.demo && !simulated && !reportedByFeed && !fanStarted && lastBall && !cur && !status.finished
    ? { tapped: tappedByMe, taps: tapTimes.length, onTap: () => session.reviewApi.tap(ballKey), label: lastBall.label }
    : null;

  return { drs, dispatch, events, choose, expire, reveal, finish, verdicts, fan };
}
