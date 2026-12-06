// Short lines for a lost call, and what size a celebration is. Pure.
export const LOSS_LINES = ['So close', "Next over's yours"];
export const BIG_WIN = 50; // points: over this, the celebration is bigger

/** A stable pick from a string (so the same verdict always shows the same line). */
export function lossLine(seed = '') {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return LOSS_LINES[h % LOSS_LINES.length];
}

/** How many confetti pieces: a normal win, or a big one (over 50 points). */
export const confettiCount = (points) => (points > BIG_WIN ? 64 : 28);
