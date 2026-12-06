// Room chat rules: limits, a simple word filter, rate limit, unread counts and system cards. Pure.
import { isWicketKind } from '../match/cricsheet.js';
import { shortName } from '../match/cricsheet.js';

export const MAX_LENGTH = 300;
export const MIN_GAP_MS = 1000;
export const KEEP_MESSAGES = 100;
/** Six quick reactions; each sends instantly. */
export const REACTIONS = ['👏', '🔥', '😮', '😂', '😬', '🏏'];

const BAD_WORDS = ['fuck', 'shit', 'bitch', 'bastard', 'asshole', 'dick', 'cunt', 'slut', 'whore', 'nigger', 'faggot', 'chutiya', 'madarchod', 'bhenchod', 'gandu', 'harami'];
// Whole words (with a common ending) only, so innocent words that contain one are left alone.
const WORD_EDGE = '\\b';
const BAD_RE = new RegExp(`${WORD_EDGE}(?:${BAD_WORDS.join('|')})(?:s|es|ed|ing|y|er|head)?${WORD_EDGE}`, 'gi');

/** Mask bad words with asterisks, keeping the first letter. */
export function cleanText(text) {
  return text.replace(BAD_RE, (w) => w[0] + '*'.repeat(w.length - 1));
}

/**
 * Check and tidy a message before it is sent.
 * @returns {{ ok: true, text: string } | { ok: false, reason: 'empty' | 'too-long' }}
 */
export function prepareMessage(raw) {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (text.length === 0) return { ok: false, reason: 'empty' };
  if (text.length > MAX_LENGTH) return { ok: false, reason: 'too-long' };
  return { ok: true, text: cleanText(text) };
}

/** One message per second. `last` is the time (ms) of the previous send, or 0. */
export function checkRate(last, now, gap = MIN_GAP_MS) {
  const wait = last + gap - now;
  return wait > 0 ? { ok: false, waitMs: wait } : { ok: true, waitMs: 0 };
}

export const isReaction = (text) => REACTIONS.includes(text);

/** Messages as a sorted list: newest last, only the latest KEEP_MESSAGES. */
export function visibleMessages(map = {}) {
  return Object.entries(map)
    .map(([key, m]) => ({ key, ...m }))
    .sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0) || a.key.localeCompare(b.key))
    .slice(-KEEP_MESSAGES);
}

/** People's messages and reactions after `lastReadTs`, not yours. System cards do not count. */
export function unreadCount(messages, lastReadTs, meId) {
  return messages.filter((m) => m.kind !== 'system' && m.pid !== meId && (m.ts ?? 0) > lastReadTs).length;
}

/** The label for "when": the latest ball bowled as over.ball, for example 14.3. */
export function ballLabel(events) {
  for (let i = events.length - 1; i >= 0; i--) if (events[i].type === 'ball') return events[i].label;
  return '';
}

/**
 * System cards for events: wickets, sixes and reviews (plus an innings or match end).
 * Each has a key made from the event, so every client posting it writes the same card.
 */
export function systemCards(events) {
  const cards = [];
  for (const e of events) {
    if (e.type === 'ball') {
      const out = e.wickets.find((w) => isWicketKind(w.kind));
      if (out) cards.push({ key: `s${e.seq}w`, tone: 'wicket', label: e.label, seq: e.seq, text: `Wicket: ${shortName(out.playerOut)} ${out.kind}, bowler ${shortName(e.bowler)}` });
      else if (e.runs.batter === 6) cards.push({ key: `s${e.seq}6`, tone: 'six', label: e.label, seq: e.seq, text: `Six: ${shortName(e.batter)} off ${shortName(e.bowler)}` });
      if (e.review) {
        const r = e.review;
        cards.push({ key: `s${e.seq}r`, tone: 'review', label: e.label, seq: e.seq, text: `Review by ${r.by}: ${r.decision}${r.umpiresCall ? ", umpire's call" : ''}` });
      }
    } else if (e.type === 'innings-end') {
      cards.push({ key: `s${e.seq}i`, tone: 'info', label: '', seq: e.seq, text: `Innings over: ${e.battingTeam} ${e.runs}/${e.wickets}` });
    } else if (e.type === 'match-end') {
      cards.push({ key: `s${e.seq}m`, tone: 'info', label: '', seq: e.seq, text: e.result });
    }
  }
  return cards;
}

/** Words for screen readers, one per reaction. */
export const REACTION_NAMES = ['Clap', 'Fire', 'Wow', 'Laugh', 'Ouch', 'Bat'];
