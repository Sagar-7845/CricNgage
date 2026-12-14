// Booking rules for the screens: money, the countdown and what to tell the person. Pure.
// The server is the judge of counts, prices and expiry; this only shows them.

/** Whole paise to rupees: 150000 -> "₹1,500". */
export function rupees(paise) {
  const whole = paise % 100 === 0;
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** A preview of the bill before paying: the same 10% fee the server charges, fractions of a paisa dropped. */
export function feeBreakdown(pricePerPerson, quantity) {
  const base = pricePerPerson * quantity;
  const fee = Math.floor(base / 10);
  return { base, fee, total: base + fee };
}

/** Seconds left on a hold, by the server's clock. Never below 0. */
export const secondsLeft = (expiresAt, serverNow) => Math.max(0, Math.ceil((Date.parse(expiresAt) - serverNow) / 1000));

export const countdownText = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export const eventDate = (iso) => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const mostPlaces = (tier) => Math.max(1, Math.min(tier.max_per_booking, tier.available));

export const seatText = (seats) => (seats.length === 1 ? `Seat ${seats[0]}` : `Seats ${seats[0]} to ${seats[seats.length - 1]}`);

const say = (kind, title, text) => ({ kind, title, text });

export const soldOut = (tierName) => say('sold-out', 'Sold out', `All ${tierName} places are taken.`);
export const notEnough = (tierName, left) => say('not-enough', 'Not enough places', `Only ${left} ${left === 1 ? 'place' : 'places'} left in ${tierName}. Choose fewer.`);
export const expired = () => say('expired', 'Your hold expired', 'The places went back on sale. Hold them again if they are still there.');
export const held = (quantity) => say('held', 'Places held', `${quantity} ${quantity === 1 ? 'place is' : 'places are'} yours for a few minutes.`);
export const cancelled = () => say('cancelled', 'Hold cancelled', 'The places are back on sale.');

/** Anything else that went wrong, in plain words. `error` is an ApiError. */
export function problem(error) {
  // 0: nothing came back. 502 to 504: the host is still starting the server
  if (error?.status === 0 || (error?.status >= 502 && error?.status <= 504)) return say('offline', "Can't reach the server", 'Check your connection and try again.');
  if (error?.status >= 500) return say('error', 'The server had a problem', 'Try again in a moment.');
  return say('error', 'That did not work', error?.detail ?? 'Try again.');
}
