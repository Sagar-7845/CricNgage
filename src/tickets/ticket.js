// Ticket helpers: the booking reference, the address its QR code opens, and plain-words labels.
// Pure, so it is unit tested. The server makes the reference; this only shows and reads it.

/** "AB3DEFGH7K" -> "AB3DE-FGH7K": easier to read out and type. */
export function formatRef(ref) {
  const clean = cleanRef(ref);
  return clean.length > 5 ? `${clean.slice(0, 5)}-${clean.slice(5)}` : clean;
}

/** What a person typed, in the stored form: " ab3de-fgh7k " -> "AB3DEFGH7K". */
export const cleanRef = (text) => String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** The page a ticket's QR code opens. A path (not a #hash), so any phone camera opens it. */
export const verifyPath = (ref) => `/verify/${cleanRef(ref)}`;
export const verifyUrl = (origin, ref) => `${origin}${verifyPath(ref)}`;

/** The reference in /verify/REF, or null when the address is anything else. */
export function refFromPath(pathname) {
  const match = /^\/verify\/([A-Za-z0-9-]{1,20})\/?$/.exec(String(pathname ?? ''));
  return match ? cleanRef(match[1]) || null : null;
}

/** The labels for a row of "My tickets". */
export const STATUS_LABELS = { paid: 'Paid', held: 'Held, not paid yet', expired: 'Expired' };

export const DEMO_LINE = 'DEMO TICKET, no entry value, no money taken';

/** Why a ticket lookup or check failed, in plain words. `error` is an ApiError. */
export function lookupProblem(error) {
  if (error?.status === 404) return { kind: 'not-found', text: 'Not found. Check the reference and the name.' };
  if (error?.status === 422) return { kind: 'not-found', text: 'Type the reference and the name.' };
  if (error?.status === 0 || (error?.status >= 502 && error?.status <= 504)) return { kind: 'offline', text: 'The server is waking up or cannot be reached. Try again in a moment.' };
  return { kind: 'error', text: 'That did not work. Try again.' };
}
