import { useEffect } from 'react';
import { applyTheme, themeFor } from './rivalry.js';

/** Applies the Floodlit Rivalry theme for these two teams and the team you back. */
export function useRivalryTheme(teams, supported) {
  const key = `${teams.join('|')}::${supported ?? ''}`;
  useEffect(() => {
    applyTheme(themeFor(teams, supported));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
