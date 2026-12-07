// Connection state for the banners. Pure functions here; the React store is in netStore.js.

/** 'offline' (the device has no network), 'reconnecting' (in a room whose link dropped) or 'online'. */
export function linkState({ online, roomConnected, inRoom }) {
  if (!online) return 'offline';
  if (inRoom && roomConnected === false) return 'reconnecting';
  return 'online';
}

/** The banner to show: coming back from a bad link gives a short 'back', otherwise the link state. */
export function bannerKind(prev, next) {
  if (next === 'online') return prev === 'offline' || prev === 'reconnecting' ? 'back' : 'online';
  return next;
}

export const BACK_MS = 2500;

export const STATUS_TEXT = Object.freeze({
  update: 'New version available',
  offline: 'Offline: demo and solo still work',
  reconnecting: 'Reconnecting… your calls are saved',
  back: 'Back online',
});

/** Low-data mode should switch on by itself on Save-Data or a 2G connection. */
export function detectLowData(conn) {
  if (!conn) return false;
  return conn.saveData === true || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
}
