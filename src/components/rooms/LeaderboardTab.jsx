import { FEATURES } from '../../points/ledger.js';
import { teamCode, teamSlug } from '../../match/preferences.js';
import { Sheet } from '../Sheet.jsx';

const SOURCE_LABEL = Object.fromEntries(FEATURES.map((f) => [f.id, f.label]));

/** A compact top-3 strip, used above the chat. */
export function TopThree({ ranking, me }) {
  const top = ranking.slice(0, 3);
  return (
    <ol className="top3" aria-label="Top three">
      {top.map((r) => (
        <li key={r.id} data-team={teamSlug(r.team ?? '')} className={r.id === me ? 'is-me' : ''}>
          <span className="top3__rank">{r.rank}</span>
          <span className="top3__name">{r.nickname}</span>
          <span className="top3__pts">{r.total}</span>
        </li>
      ))}
    </ol>
  );
}

export function Standings({ standings, me, final }) {
  const { ranking, teams } = standings;
  return (
    <>
      <ol className="board-list">
        {ranking.map((r) => (
          <li key={r.id} data-team={teamSlug(r.team ?? '')} className={r.id === me ? 'is-me' : ''}>
            <span className="board-list__rank">{r.rank}</span>
            <span className="board-list__who">
              <span className="team-dot" aria-hidden="true" />
              <span className="board-list__name">{r.nickname}{r.id === me ? ' (you)' : ''}</span>
              {!final && <span className={`presence ${r.online ? 'is-online' : ''}`} aria-label={r.online ? 'online' : 'away'} />}
              <span className="board-list__split">
                {Object.entries(r.bySource).filter(([, v]) => v > 0).map(([s, v]) => `${SOURCE_LABEL[s] ?? s} ${v}`).join(' · ') || 'No points yet'}
              </span>
            </span>
            <span className="board-list__pts">{r.total}</span>
          </li>
        ))}
      </ol>
      <h3 className="brain__h">Teams</h3>
      <ul className="team-totals">
        {teams.map((t) => (
          <li key={t.team} data-team={teamSlug(t.team)}>
            <span className="team-dot" aria-hidden="true" />
            <span>{teamCode(t.team)}</span>
            <span className="team-totals__n">{t.players} player{t.players === 1 ? '' : 's'}</span>
            <strong>{t.total}</strong>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The room leaderboard: live while the match is on, final standings once it ends. */
/** A compact leaderboard for the side panel: the top five and the team totals. */
export function CompactBoard({ standings, me }) {
  const top = standings.ranking.slice(0, 5);
  return (
    <section className="compact-board" aria-labelledby="cb-h">
      <h2 id="cb-h" className="group__title">Leaderboard</h2>
      <ol className="compact-board__list">
        {top.map((r) => (
          <li key={r.id} data-team={teamSlug(r.team ?? '')} className={r.id === me ? 'is-me' : ''}>
            <span className="compact-board__rank">{r.rank}</span>
            <span className="team-dot" aria-hidden="true" />
            <span className="compact-board__name">{r.nickname}</span>
            <span className="compact-board__pts">{r.total}</span>
          </li>
        ))}
      </ol>
      <p className="compact-board__teams">
        {standings.teams.map((t) => (
          <span key={t.team} data-team={teamSlug(t.team)}><span className="team-dot" aria-hidden="true" /> {teamCode(t.team)} <strong>{t.total}</strong></span>
        ))}
      </p>
    </section>
  );
}

export function LeaderboardTab({ standings, me, matchOver, embedded = false }) {
  if (embedded) {
    return (
      <section className="group" aria-label="Player ranking">
        <h2 className="group__title">{matchOver ? 'Final standings' : 'Leaderboard'}</h2>
        <Standings standings={standings} me={me} final={matchOver} />
      </section>
    );
  }
  return (
    <main className="screen tabscreen">
      <header className="room__head">
        <h1 className="room__title"><span className="tape-tag">{matchOver ? 'Final standings' : 'Leaderboard'}</span></h1>
      </header>
      <section className="panel" aria-label="Player ranking">
        <Standings standings={standings} me={me} final={matchOver} />
      </section>
      <p className="room__credit">Points only. They come from Play the over, Challenges and Next Over Calls.</p>
    </main>
  );
}

/** Shown once when the match ends. */
export function FinalStandings({ open, standings, me, onClose }) {
  const winner = standings.ranking[0];
  return (
    <Sheet open={open} title="Final standings" onClose={onClose}>
      {winner && winner.total > 0 && (
        <p className="claim__quote">{winner.id === me ? 'You win the room.' : `${winner.nickname} wins the room.`}</p>
      )}
      <Standings standings={standings} me={me} final />
    </Sheet>
  );
}
