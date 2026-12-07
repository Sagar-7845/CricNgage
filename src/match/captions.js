// Captions for catch-up moments. A caption is at most 12 words. The AI function (api/caption.py)
// writes them from a compact description; if it is slow, missing or wrong, prewritten templates
// are used. Nothing personal is ever described: player names are public match data, and room
// moments carry no nicknames. Pure apart from `fetchCaptions`, which takes an injectable fetch.
import { nameOf } from './catchup.js';

export const MAX_CAPTION_WORDS = 12;
export const CAPTION_TIMEOUT_MS = 4000;
export const CAPTION_URL = '/api/caption';

const words = (s) => String(s).trim().split(/\s+/).filter(Boolean);
/** Keep a caption to 12 words and a single line. */
export function clamp(text) {
  const w = words(String(text ?? '').replace(/[\r\n]+/g, ' '));
  return w.slice(0, MAX_CAPTION_WORDS).join(' ');
}

const HOW = { caught: 'caught', bowled: 'bowled', lbw: 'lbw', 'run out': 'run out', stumped: 'stumped', 'caught and bowled': 'caught and bowled', 'hit wicket': 'hit wicket' };

/**
 * The compact facts for one moment: only data from the match log and the points rules. No
 * nicknames, no ids that point at a person. This is exactly what is sent for a caption.
 */
export function describe(m) {
  const d = m.data ?? {};
  const base = { id: m.id, k: m.kind, ball: m.label, inn: m.innings };
  if (m.score) base.score = `${m.score.runs}/${m.score.wickets} after ${m.score.overs} overs`;
  if (m.score?.need != null && m.score.target) base.need = m.score.need;
  switch (m.kind) {
    case 'wicket': return { ...base, batter: nameOf(d.player), bowler: nameOf(d.bowler), how: HOW[d.how] ?? d.how, made: d.made };
    case 'six': case 'four': case 'fifty': case 'hundred': return { ...base, batter: nameOf(d.player), bowler: nameOf(d.bowler) };
    case 'over': return { ...base, runs: d.runs, wickets: d.wickets, bowler: nameOf(d.bowler), over: d.over };
    case 'swing': return { ...base, towards: d.toward, shift: d.points, chance: d.chance };
    case 'review': return { ...base, batter: nameOf(d.player), bowler: nameOf(d.bowler), final: d.final, outcome: d.outcome };
    case 'room': return { ...base, sub: d.sub, points: d.points, feature: d.feature };
    default: return base;
  }
}

const pick = (list, id) => list[[...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length];

/** Prewritten captions, used when the AI is off, slow or not trusted. Only facts in `describe`. */
export function templateCaption(m) {
  const d = describe(m);
  const T = {
    wicket: [`${d.batter} goes! ${d.bowler} strikes.`, `Big wicket: ${d.batter} out, ${d.how}.`, `${d.bowler} gets ${d.batter}. Huge moment.`],
    six: [`${d.batter} sends it into the stands!`, `Six! ${d.batter} clears the rope.`, `Massive hit from ${d.batter}.`],
    four: [`${d.batter} finds the boundary.`, `Four more from ${d.batter}.`, `Pure timing, ${d.batter} picks the gap.`],
    fifty: [`Fifty for ${d.batter}! Bat raised.`, `${d.batter} brings up a fine fifty.`, `Half-century for ${d.batter}.`],
    hundred: [`A hundred for ${d.batter}! Special.`, `Century for ${d.batter}. Stand up and clap.`],
    over: [`${d.runs} runs off that over. ${d.bowler} is hit.`, `Expensive over: ${d.runs} taken off ${d.bowler}.`],
    swing: [`The match swings towards ${d.towards}.`, `Momentum shifts to ${d.towards} here.`],
    review: [d.outcome === 'overturned' ? `Review! The on-field call is overturned.` : `Review! The on-field call stands.`, `Third umpire has the final word.`],
    room: d.sub === 'lead' ? [`New leader in the room!`, `The room leaderboard has a new top spot.`] : d.sub === 'challenge' ? [`A Challenge is settled in the room.`, `Challenge won, points on the board.`] : [`A big call lands for ${d.points} points.`, `Great call, ${d.points} points earned.`],
  };
  return clamp(pick(T[m.kind] ?? [`Big moment at ${m.label}.`], m.id));
}

/** The request body for one catch-up: every moment in one request. */
export const captionRequest = (matchTitle, moments) => ({ match: matchTitle, moments: moments.map(describe) });

/**
 * Ask the function for captions, giving up after 4 seconds. Always resolves to `{ captions, source }`
 * where `captions` maps moment id to text (empty on any failure) and source is 'ai' or 'fallback'.
 */
export async function fetchCaptions(matchTitle, moments, { fetchImpl = typeof fetch === 'function' ? fetch : null, url = CAPTION_URL, timeoutMs = CAPTION_TIMEOUT_MS } = {}) {
  if (!fetchImpl || !moments.length) return { captions: {}, source: 'fallback' };
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), timeoutMs);
  try {
    const res = await Promise.race([
      fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(captionRequest(matchTitle, moments)), signal: ctl?.signal }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
    ]);
    if (!res.ok) return { captions: {}, source: 'fallback' };
    const body = await res.json();
    const out = {};
    for (const m of moments) {
      const c = body?.captions?.[m.id];
      if (typeof c === 'string' && c.trim()) out[m.id] = clamp(c);
    }
    return { captions: out, source: body?.source === 'ai' && Object.keys(out).length ? 'ai' : 'fallback' };
  } catch {
    return { captions: {}, source: 'fallback' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Captions for a catch-up, one per moment: a cached one first, then (for the rest, in a single
 * request) the AI's, then a template. `cache` is { read(): Promise<map>, write(map): Promise }.
 * `onAi` receives only the captions the AI wrote, so only those are cached.
 */
export async function resolveCaptions(matchTitle, moments, { cache = null, offline = false, ...opts } = {}) {
  // Offline or in Low-data mode: no network at all, template captions only.
  if (offline) {
    const out = {};
    for (const m of moments) out[m.id] = clamp(templateCaption(m));
    return { captions: out, source: 'fallback' };
  }
  const have = {};
  try {
    Object.assign(have, (await cache?.read?.()) ?? {});
  } catch {
    // no cache: carry on
  }
  const missing = moments.filter((m) => !have[m.id]);
  let source = missing.length ? 'fallback' : 'cache';
  if (missing.length) {
    const r = await fetchCaptions(matchTitle, missing, opts);
    source = r.source;
    if (r.source === 'ai') {
      Object.assign(have, r.captions);
      cache?.write?.(r.captions)?.catch?.(() => {});
    }
  }
  const out = {};
  for (const m of moments) out[m.id] = clamp(have[m.id] ?? templateCaption(m));
  return { captions: out, source };
}
