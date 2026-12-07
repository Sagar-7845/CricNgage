// Delayed-feed detection: has the score stopped moving for longer than the replay speed explains?
// Pure. `BALL_SECONDS` is the replay's pace at 1x (match/feed.js); at 10x a ball comes every 4 s.

export const BALL_SECONDS = 40;
export const SLACK_MS = 8000;
/** A burst this big after a stall is summarised in a Catch-up prompt instead of played out ball by ball. */
export const BURST_BALLS = 3;

/** How long a ball may take to arrive at this speed before we call the score late. */
export const expectedGapMs = (speed) => (BALL_SECONDS * 1000) / Math.max(1, speed || 1) + SLACK_MS;

/** Is the score late? Only while the match is playing and not finished. */
export function isDelayed({ playing, finished, speed, lastUpdateAt, now }) {
  if (!playing || finished || lastUpdateAt == null) return false;
  return now - lastUpdateAt > expectedGapMs(speed);
}

/** After a stall, did a burst of balls arrive at once? (Then summarise, do not replay each celebration.) */
export const isBurst = (added, wasDelayed) => Boolean(wasDelayed) && added >= BURST_BALLS;
