// Remembers your pre-match calls (Toss Call and Star Picks) so a refresh keeps them.
// One entry per place you play: solo, or a room code. Storage is injectable for tests.
const KEY = 'cricngage.prematch';

const clean = (v) => ({
  toss: { winner: typeof v?.toss?.winner === 'string' ? v.toss.winner : null, decision: v?.toss?.decision === 'bat' || v?.toss?.decision === 'field' ? v.toss.decision : null },
  star: { captain: typeof v?.star?.captain === 'string' ? v.star.captain : null, vice: typeof v?.star?.vice === 'string' ? v.star.vice : null },
});

export const emptyPrematch = () => clean(null);

export function loadPrematch(place = 'solo', storage = globalThis.localStorage) {
  try {
    return clean(JSON.parse(storage.getItem(KEY) ?? '{}')[place]);
  } catch {
    return emptyPrematch();
  }
}

export function savePrematch(place, value, storage = globalThis.localStorage) {
  try {
    const all = JSON.parse(storage.getItem(KEY) ?? '{}');
    storage.setItem(KEY, JSON.stringify({ ...all, [place]: clean(value) }));
  } catch {
    /* storage unavailable: the picks just last for this visit */
  }
}

/** Captain and vice-captain must be different players. Choosing one that is already the other swaps it out. */
export function chooseStar(star, role, name) {
  const other = role === 'captain' ? 'vice' : 'captain';
  return { ...star, [role]: name || null, [other]: star[other] === name ? null : star[other] };
}

/** The 2 minute pre-match window in a room, counted from the room's creation. */
export const PREMATCH_SECONDS = 120;
export const prematchLeft = (createdAt, now, seconds = PREMATCH_SECONDS) => Math.max(0, Math.ceil((createdAt + seconds * 1000 - now) / 1000));
