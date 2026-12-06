// The room you were last in on this device, so a refresh puts you back. Storage is injectable.
export const ROOM_KEY = 'cricngage.room';

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadRoomMemory(code, storage = defaultStorage()) {
  try {
    const m = JSON.parse(storage?.getItem(ROOM_KEY) ?? 'null');
    return m && m.code === code && typeof m.team === 'string' ? m : null;
  } catch {
    return null;
  }
}

export function saveRoomMemory(code, team, storage = defaultStorage()) {
  try {
    if (code === null) storage?.removeItem(ROOM_KEY);
    else storage?.setItem(ROOM_KEY, JSON.stringify({ code, team }));
  } catch {
    // remembering is best effort
  }
}
