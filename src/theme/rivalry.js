// Floodlit Rivalry: the theme comes from the two teams playing and the team you back.
// Colours live in styles/theme.css as tokens per team slug; this file only picks the slugs
// and writes them on the root element as data attributes. No colours here.
import { teamSlug } from '../match/preferences.js';

/** The teams with a token block in theme.css. Anything else uses "default". */
export const THEMED = ['mi', 'csk'];

const slugOf = (team) => {
  const s = team ? teamSlug(team) : '';
  return THEMED.includes(s) ? s : 'default';
};

/**
 * The theme for a match. Team A is the team you back (so the gradient reads from your side),
 * team B is the other; `me` is the accent. Without a choice yet, the match's second team leads.
 * @param {string[]} teams  the two teams playing
 * @param {string|null} supported  the team you back, if chosen
 */
export function themeFor(teams, supported = null) {
  const [first, second] = teams;
  const mine = supported && teams.includes(supported) ? supported : second;
  const other = mine === first ? second : first;
  return { a: slugOf(mine), b: slugOf(other), me: slugOf(mine) };
}

/** Writes the theme on an element (the root by default). */
export function applyTheme(theme, root = typeof document === 'undefined' ? null : document.documentElement) {
  if (!root) return;
  root.dataset.teamA = theme.a;
  root.dataset.teamB = theme.b;
  root.dataset.me = theme.me;
}
