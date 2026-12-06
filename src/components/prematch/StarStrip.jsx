import { formatPoints } from '../../match/starPicks.js';
import { shortName } from '../../match/cricsheet.js';
import { FlapBoard } from '../SplitFlap.jsx';
import { Player } from '../avatars/PlayerContext.jsx';

/** Both Star Picks and their points so far, live. */
export function StarStrip({ summary }) {
  const picks = [summary.captain, summary.vice].filter(Boolean);
  if (picks.length === 0) return null;
  return (
    <section className="starstrip" aria-label="Star Picks">
      <h2 className="starstrip__title">Star Picks</h2>
      <ul className="starstrip__list">
        {picks.map((p) => (
          <li key={p.role}>
            <Player name={p.name} size={32} />
            <span className="starstrip__role">{p.role === 'captain' ? 'C' : 'VC'} {p.multiplier}x</span>
            <span className="starstrip__name">{shortName(p.name)}</span>
            <span className="starstrip__pts">{formatPoints(p.points)}</span>
          </li>
        ))}
      </ul>
      <p className="starstrip__total">
        Total <FlapBoard value={summary.total} pad={2} size="m" label={`${summary.total} Star Picks points`} />
      </p>
    </section>
  );
}
