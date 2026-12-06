import { createContext, useContext } from 'react';
import { isHidden } from './manager.js';

/** Which overlay is visible right now ('drs', 'death', 'call', 'banner', 'verdict', 'coach' or null). */
export const OverlayContext = createContext({ shown: null });

/** True when another overlay is showing, so this one waits its turn (its state and timers keep running). */
export function useOverlayHidden(kind) {
  return isHidden(useContext(OverlayContext).shown, kind);
}
