import { useCallback, useEffect, useState } from 'react';
import { apiEnabled } from '../api/config.js';

/** The pages of the companion. Home is the landing screen, handled by the app root. */
export const PAGES = ['match', 'play', 'moments', 'calls', 'room', ...(apiEnabled ? ['experiences'] : [])];

/** `#/play` -> 'play'; anything else -> null. */
export const pageFromHash = (hash) => {
  const id = String(hash ?? '').replace(/^#\/?/, '');
  return PAGES.includes(id) ? id : null;
};

/**
 * The current page, kept in the URL hash (`#/match`, `#/play`, `#/calls`, `#/room`) so the browser's
 * back button works and a page can be linked. The hash is used (not the path) so `/room/CODE`
 * links keep working.
 */
export function usePage(initial = 'match') {
  const [page, setPageState] = useState(() => pageFromHash(window.location.hash) ?? initial);
  useEffect(() => {
    const onHash = () => setPageState(pageFromHash(window.location.hash) ?? initial);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [initial]);
  const setPage = useCallback((next) => {
    setPageState(next);
    if (pageFromHash(window.location.hash) !== next) window.location.hash = `/${next}`;
  }, []);
  return [page, setPage];
}
