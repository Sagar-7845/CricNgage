import { CountUp } from './ui/CountUp.jsx';
import { Empty } from './ui/Empty.jsx';
import { IconCalls } from './icons.jsx';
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
          Total <strong><CountUp to={total} /></strong>
        </span>
      </summary>
      {earned.length === 0 ? (
        <Empty icon={IconCalls}>No points yet. Make a call to get on the board.</Empty>
      ) : (
        <ul className="points-summary__list">
          {earned.map((r) => (
            <li key={r.feature}>
              <span>{r.label}</span>
              <strong><CountUp to={r.points} /></strong>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
