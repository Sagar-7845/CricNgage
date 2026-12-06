/**
 * Your points and where they came from, derived from the ledger. `total` and `breakdown` come
 * from useLedger; nothing here adds anything up on its own.
 */
export function PointsSummary({ total, breakdown, open = false }) {
  const earned = breakdown.filter((r) => r.points > 0);
  return (
    <details className="calls-log points-summary" open={open || undefined}>
      <summary>
        <span>Your points</span>
        <span className="calls-log__total">
          Total <strong>{total}</strong>
        </span>
      </summary>
      {earned.length === 0 ? (
        <p className="game-area__empty">Points from Toss Call, Star Picks, Next Over Call, Milestone Call, Play the over and Challenge add up here. Points only.</p>
      ) : (
        <ul className="points-summary__list">
          {earned.map((r) => (
            <li key={r.feature}>
              <span>{r.label}</span>
              <strong>{r.points}</strong>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
