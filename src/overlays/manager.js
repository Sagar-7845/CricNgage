// The overlay manager: only one overlay is visible at a time. Pure.
// Priority, highest first: DRS review, death-over sheet, call sheets, the catch-up prompt and story, broadcast banners, verdicts, coach marks.
// A lower overlay that is wanted simply waits (its state is kept) and appears when the ones above close.

export const PRIORITY = Object.freeze(['drs', 'death', 'call', 'story', 'banner', 'verdict', 'coach']);

/** @param wanted { drs?, death?, call?, banner?, verdict?, coach? } booleans  @returns the one to show, or null */
export function pickOverlay(wanted) {
  return PRIORITY.find((k) => Boolean(wanted?.[k])) ?? null;
}

/** Is this overlay hidden right now because another one is showing? */
export const isHidden = (shown, kind) => shown !== null && shown !== kind;

/** A broadcast banner that waited too long is stale (the ball has moved on): drop it after this long. */
export const BANNER_MAX_WAIT_MS = 2500;
export const BANNER_MS = 1200;

/** Banners waiting their turn: keep those that are still fresh, oldest first. */
export function freshBanners(queue, now, maxWait = BANNER_MAX_WAIT_MS) {
  return queue.filter((b) => now - b.at <= maxWait);
}

// Connection and update notices are a slim strip, not a modal overlay: they never hide a call sheet
// (a call's timer must stay visible). Only one shows at a time, most urgent first.
export const STATUS_PRIORITY = Object.freeze(['update', 'offline', 'reconnecting', 'notice', 'back']);

/** @param wanted { update?, offline?, reconnecting?, notice?, back? } booleans  @returns the one notice to show, or null */
export function pickStatus(wanted) {
  return STATUS_PRIORITY.find((k) => Boolean(wanted?.[k])) ?? null;
}
