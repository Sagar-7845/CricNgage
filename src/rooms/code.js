// Room codes and share links. Pure.

/** No 0/O/1/I/L so a code read aloud or squinted at is still unambiguous. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export function generateCode(rng = Math.random) {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  return code;
}

/** Tidy what a person typed or pasted; returns null unless it is a valid code. */
export function normalizeCode(input) {
  const code = String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== CODE_LENGTH) return null;
  return [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

export const roomPath = (code) => `/room/${code}`;
export const shareLink = (code, origin) => `${origin}${roomPath(code)}`;

/** The room code in a pathname such as /room/ABC234, else null. */
export function codeFromPath(pathname) {
  const m = /^\/room\/([^/]+)\/?$/i.exec(pathname ?? '');
  return m ? normalizeCode(m[1]) : null;
}

export function whatsappLink(code, origin, team) {
  const text = `Join my CricNgage room ${code} and watch the match with me${team ? ` (I back ${team})` : ''}: ${shareLink(code, origin)}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
