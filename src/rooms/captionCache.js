// Captions cached per match and ball in the Realtime Database: captions/{matchId}/{momentId} = text.
// Only text the AI wrote is stored (never a template), and nothing about a person.
import { get, ref, update } from 'firebase/database';

const MAX = 120;

export function captionCache(db, matchId) {
  if (!db) return null;
  return {
    async read() {
      const snap = await get(ref(db, `captions/${matchId}`));
      return snap.exists() ? snap.val() : {};
    },
    async write(map) {
      const clean = Object.fromEntries(Object.entries(map).filter(([id, t]) => /^[a-z0-9-]{1,60}$/i.test(id) && typeof t === 'string' && t.length <= MAX));
      if (Object.keys(clean).length) await update(ref(db, `captions/${matchId}`), clean);
    },
  };
}
