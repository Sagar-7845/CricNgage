/** Small chip showing what the AI predicted for the last ball and how sure it was. */
export function AiReadChip({ ball }) {
  const pct = Math.round(ball.confidence * 100);
  let verdict;
  let tone;
  if (ball.timedOut) {
    verdict = 'No pick from you';
    tone = 'muted';
  } else if (ball.prediction === ball.playerPick) {
    verdict = 'Read you';
    tone = 'hit';
  } else {
    verdict = 'Missed';
    tone = 'miss';
  }
  return (
    <p className={`read-chip read-chip--${tone}`}>
      <span className="read-chip__label">AI read</span>
      <span className="read-chip__num" aria-label={`predicted ${ball.prediction}`}>
        {ball.prediction}
      </span>
      <span className="read-chip__conf">{pct}%</span>
      <span className="read-chip__verdict">{verdict}</span>
    </p>
  );
}
