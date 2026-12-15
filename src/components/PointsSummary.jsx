import { CountUp } from './ui/CountUp.jsx';
import { Empty } from './ui/Empty.jsx';
import { IconCalls } from './icons.jsx';
import { MATCH_POINTS_LABEL, RANK_RULE } from '../profile/labels.js';
/**
 * Your points in this match and where they came from, derived from the ledger. `total` and
 * `breakdown` come from useLedger; nothing here adds anything up on its own.
 * rankNote: also say which of these count towards the profile rank (live app with a server only)
 */
export function PointsSummary({ total, breakdown, open = false, rankNote = false }) {
  const earned = breakdown.filter((r) => r.points > 0);
  return (
    <details className="calls-log points-summary" open={open || undefined}>
      <summary>
        {/* only where a profile rank exists, so the Demo Tour and the app without a server read as before */}
        <span>{rankNote ? `Your points: ${MATCH_POINTS_LABEL.toLowerCase()}` : 'Your points'}</span>
        <span className="calls-log__total">
          Total <strong><CountUp to={total} /></strong>
        </span>
      </summary>
      {rankNote && <p className="exp-card__meta">{RANK_RULE}</p>}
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
