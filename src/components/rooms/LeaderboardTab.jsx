import { CountUp } from '../ui/CountUp.jsx';
import { useEffect, useRef, useState } from 'react';
import { FEATURES } from '../../points/ledger.js';
import { rankDeltas, ranksOf } from '../../rooms/rankChange.js';
import { FanAvatar } from '../avatars/FanAvatar.jsx';
import { TugOfWar } from './Tug.jsx';
import { IconArrowDown, IconArrowUp } from '../icons.jsx';
import { teamCode, teamSlug } from '../../match/preferences.js';
import { Sheet } from '../Sheet.jsx';

const SOURCE_LABEL = Object.fromEntries(FEATURES.map((f) => [f.id, f.label]));

/** Rank changes: how far each player moved the last time the order changed. Stays until it changes again. */
export function useRankChange(ranking) {
  const last = useRef(null);
  const [deltas, setDeltas] = useState({});
  const sig = ranking.map((r) => `${r.id}:${r.rank}`).join('|');
  useEffect(() => {
    const now = ranksOf(ranking);
    if (last.current && JSON.stringify(last.current) !== JSON.stringify(now)) {
      const d = rankDeltas(last.current, ranking);
      if (Object.values(d).some((v) => v !== 0)) setDeltas(d);
    }
    last.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return deltas;
}

export function RankArrow({ delta }) {
  if (!delta) return <span className="rank-move" aria-hidden="true" />;
  return (
    <span className={`rank-move rank-move--${delta > 0 ? 'up' : 'down'}`} aria-label={`${delta > 0 ? 'up' : 'down'} ${Math.abs(delta)}`}>
      {delta > 0 ? <IconArrowUp size={14} /> : <IconArrowDown size={14} />}
      {Math.abs(delta)}
    </span>
  );
}

/** A compact top-3 strip, used above the chat. */
export function TopThree({ ranking, me }) {
  const top = ranking.slice(0, 3);
  return (
    <ol className="top3" aria-label="Top three">
      {top.map((r) => (
        <li key={r.id} data-team={teamSlug(r.team ?? '')} className={r.id === me ? 'is-me' : ''}>
          <span className="top3__rank">{r.rank}</span>
          <span className="top3__name">{r.nickname}</span>
          <span className="top3__pts"><CountUp to={r.total} /></span>
        </li>
      ))}
    </ol>
  );
}

export function Standings({ standings, me, final }) {
  const { ranking, teams } = standings;
  const deltas = useRankChange(ranking);
  return (
    <>
      <TugOfWar teams={teams} />
      <ol className="board-list">
        {ranking.map((r) => (
          <li key={r.id} data-team={teamSlug(r.team ?? '')} className={r.id === me ? 'is-me' : ''}>
            <span className="board-list__rank">{r.rank}</span>
            <FanAvatar team={r.team} name={r.nickname} size={36} />
            <span className="board-list__who">
              <span className="board-list__name">{r.nickname}{r.id === me ? ' (you)' : ''}</span>
              {!final && <span className={`presence ${r.online ? 'is-online' : ''}`} aria-label={r.online ? 'online' : 'away'} />}
              <span className="board-list__split">
                {Object.entries(r.bySource).filter(([, v]) => v > 0).map(([s, v]) => `${SOURCE_LABEL[s] ?? s} ${v}`).join(' · ') || 'No points yet'}
              </span>
            </span>
            <span className="board-list__pts"><CountUp to={r.total} /></span>
            <RankArrow delta={deltas[r.id]} />
          </li>
        ))}
      </ol>
    </>
  );
}

/** The room leaderboard: live while the match is on, final standings once it ends. */
/** A compact leaderboard for the side panel: the top five and the team totals. */
export function CompactBoard({ standings, me }) {
  const top = standings.ranking.slice(0, 5);
  const deltas = useRankChange(standings.ranking);
  return (
    <section className="compact-board" aria-labelledby="cb-h">
      <h2 id="cb-h" className="group__title">Leaderboard</h2>
      <TugOfWar teams={standings.teams} />
      <ol className="compact-board__list">
        {top.map((r) => (
          <li key={r.id} data-team={teamSlug(r.team ?? '')} className={r.id === me ? 'is-me' : ''}>
            <span className="compact-board__rank">{r.rank}</span>
            <FanAvatar team={r.team} name={r.nickname} size={28} />
            <span className="compact-board__name">{r.nickname}</span>
            <span className="compact-board__pts"><CountUp to={r.total} /></span>
            <RankArrow delta={deltas[r.id]} />
          </li>
        ))}
      </ol>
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
export function FinalStandings({ open, standings, me, onClose, info }) {
  const winner = standings.ranking[0];
  const [state, setState] = useState('idle'); // idle | busy | done | error
  async function share() {
    setState('busy');
    try {
      const { cardModel, renderShareCard, shareOrDownload } = await import('../../share/shareCard.js');
      const model = cardModel({ info, standings, me });
      const blob = await renderShareCard(model);
      const how = await shareOrDownload(blob, 'cricngage-result.png', `${model.title}: ${model.result}`);
      setState(how === 'cancelled' ? 'idle' : how);
    } catch {
      setState('error');
    }
  }
  return (
    <Sheet open={open} title="Final standings" onClose={onClose}>
      {winner && winner.total > 0 && (
        <p className="claim__quote">{winner.id === me ? 'You win the room.' : `${winner.nickname} wins the room.`}</p>
      )}
      <Standings standings={standings} me={me} final />
      {info && (
        <div className="share">
          <button type="button" className="btn btn--primary btn--wide" disabled={state === 'busy'} onClick={share}>
            {state === 'busy' ? 'Drawing the card…' : 'Share result'}
          </button>
          <p className="share__note" role="status">
            {state === 'shared' ? 'Shared.' : state === 'downloaded' ? 'Saved as an image.' : state === 'error' ? 'Could not make the card. Try again.' : ''}
          </p>
        </div>
      )}
    </Sheet>
  );
}
