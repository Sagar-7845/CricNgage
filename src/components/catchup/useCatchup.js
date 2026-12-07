import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MAX_MOMENTS, listMoments, momentsSince, roomMoments, shouldCatchUp, withScores } from '../../match/catchup.js';
import { resolveCaptions, templateCaption } from '../../match/captions.js';
import { getFx } from '../../fx/fx.js';
import { getRoomsDb } from '../../rooms/firebase.js';
import { captionCache } from '../../rooms/captionCache.js';
import { MATCH_ID } from '../../rooms/roomApi.js';

/**
 * Catch-up Moments state: the prompt, the story and the captions.
 *  - Join: the first time there are balls on screen when you arrive (a room, or Live Match after the first ball).
 *  - Return: the tab was hidden for more than 2 minutes (Page Visibility API).
 *  - Request: `ask(sinceSeq)`, used by the Demo Tour's "Join late".
 * Captions for the moments are fetched while the prompt is on screen (one request for all of
 * them, cached per match and ball in Firebase), so by the time you tap Catch up they are ready.
 * Nothing here is sent anywhere except match facts (see match/captions.js describe).
 */
export function useCatchup({ events, info, enabled, autoJoin = true, model, reviews, entries, nameOf, matchTitle }) {
  const [prompt, setPrompt] = useState(null); // { since, moments }
  const [story, setStory] = useState(null); // { moments, index }
  const [captions, setCaptions] = useState({});
  const [request, setRequest] = useState(null);
  const latest = useRef({ events, entries });
  latest.current = { events, entries };
  const cache = useMemo(() => captionCache(getRoomsDb(), MATCH_ID), []);
  const roomFor = useCallback(() => roomMoments(latest.current.entries ?? [], latest.current.events, nameOf), [nameOf]);

  const load = useCallback((moments) => {
    resolveCaptions(matchTitle, moments, { cache, offline: (typeof navigator !== 'undefined' && navigator.onLine === false) || getFx().lowData }).then((r) => setCaptions((c) => ({ ...c, ...r.captions }))).catch(() => {});
  }, [matchTitle, cache]);

  const open = useCallback((since) => {
    const { events: ev } = latest.current;
    if (!ev.some((e) => e.type === 'ball')) return;
    const moments = withScores(momentsSince(ev, info, since, { model, reviews, room: roomFor() }), ev, info);
    if (!moments.length) return;
    setPrompt({ since, moments });
    load(moments);
  }, [info, model, reviews, roomFor, load]);

  // join: the first time balls are on screen, more than a couple means we arrived after the start
  const joined = useRef(false);
  useEffect(() => {
    if (!enabled || !autoJoin || joined.current) return;
    const balls = events.reduce((n, e) => n + (e.type === 'ball' ? 1 : 0), 0);
    if (!balls) return;
    joined.current = true;
    if (balls > 2) open(-1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, autoJoin, events]);

  // return after more than 2 minutes away
  const away = useRef(null);
  useEffect(() => {
    if (!enabled) return undefined;
    const onChange = () => {
      if (document.hidden) {
        away.current = { at: Date.now(), seq: latest.current.events.length - 1 };
      } else if (away.current) {
        const { at, seq } = away.current;
        away.current = null;
        if (shouldCatchUp(Date.now() - at)) setRequest({ since: seq });
      }
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [enabled]);

  // a request waits for the log to be on screen, then opens the prompt
  useEffect(() => {
    if (!request || !enabled || events.length < (request.minEvents ?? 0)) return;
    setRequest(null);
    open(request.since);
  }, [request, enabled, events, open]);

  const ask = useCallback((since = -1, minEvents = 0) => setRequest({ since, minEvents }), []);
  const skip = useCallback(() => setPrompt(null), []);
  const start = useCallback(() => {
    setPrompt((p) => {
      if (p) setStory({ moments: p.moments, index: 0 });
      return null;
    });
  }, []);
  const close = useCallback(() => setStory(null), []);
  const go = useCallback((index) => setStory((s) => (s ? { ...s, index: Math.max(0, Math.min(s.moments.length, index)) } : s)), []);

  // the Moments page
  const all = useMemo(() => (enabled ? listMoments(events, info, { model, reviews, room: roomFor() }) : []), [enabled, events, info, model, reviews, roomFor]);
  const openFrom = useCallback((moment) => {
    const i = all.findIndex((m) => m.id === moment.id);
    const moments = all.slice(Math.max(0, i), Math.max(0, i) + MAX_MOMENTS);
    setStory({ moments, index: 0 });
    load(moments);
  }, [all, load]);
  const captionOf = useCallback((m) => captions[m.id] ?? templateCaption(m), [captions]);

  return { prompt, story, all, captionOf, ask, skip, start, close, go, openFrom, open };
}
