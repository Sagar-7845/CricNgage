import { tugShares } from '../../rooms/rankChange.js';
import { teamCode, teamSlug } from '../../match/preferences.js';
import { teamFill } from '../avatars/PlayerAvatar.jsx';

/** The team tug-of-war: each team's share of the points as a two-colour bar. */
export function TugOfWar({ teams }) {
  if (teams.length < 2) return null;
  const shares = tugShares(teams);
  return (
    <div className="tug" role="img" aria-label={teams.map((t) => `${teamCode(t.team)} ${t.total} points`).join(', ')}>
      <div className="tug__bar">
        {teams.map((t, i) => (
          <span key={t.team} className="tug__seg" data-team={teamSlug(t.team)} style={{ width: `${shares[i]}%`, background: teamFill(t.team) }} />
        ))}
        <span className="tug__knot" style={{ left: `${shares[0]}%` }} />
      </div>
      <div className="tug__labels">
        {teams.map((t) => (
          <span key={t.team} data-team={teamSlug(t.team)}>{teamCode(t.team)} <strong>{t.total}</strong></span>
        ))}
      </div>
    </div>
  );
}
