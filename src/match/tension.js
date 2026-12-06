// How tense the match is, 0 to 1, for the crowd sound. Pure. It reads the scoreboard and the
// momentum model: close chases, wickets and the death overs raise it; a decided match lowers it.

const clamp = (n) => Math.max(0, Math.min(1, n));

/**
 * @param sb the scoreboard (innings, wickets, legalBalls, maxOvers)
 * @param m  the momentum (see momentum.js) or null in the first innings
 */
export function tension(sb, m) {
  if (!sb?.started || sb.matchOver) return 0.1;
  const total = (sb.maxOvers ?? 20) * 6;
  const progress = clamp(sb.legalBalls / total);
  const wickets = clamp(sb.wickets / 10);
  const death = sb.legalBalls >= 90 ? 1 : 0;
  if (!m) return clamp(0.15 + 0.25 * progress + 0.15 * wickets + 0.1 * death);
  const closeness = 1 - Math.abs(2 * m.p - 1); // 1 at 50-50, 0 when decided
  return clamp(0.15 + 0.4 * closeness + 0.1 * wickets + 0.3 * progress * closeness);
}
