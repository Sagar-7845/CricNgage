import { useEffect, useState } from 'react';
import { InfoTip } from '../InfoTip.jsx';
import { shortName } from '../../match/cricsheet.js';
import { chooseStar, prematchLeft } from '../../match/prematch.js';
import { teamCode, teamSlug } from '../../match/preferences.js';
import { MULTIPLIER } from '../../match/starPicks.js';
import { DECISIONS, WINNER_CHANCE, decisionPoints, decisionShare, winnerPoints } from '../../match/toss.js';

function TossCall({ info, tossData, toss, locked, onChange }) {
  const pick = (part, value) => onChange({ ...toss, [part]: toss[part] === value ? null : value });
  return (
    <section className="panel" aria-labelledby="toss-h">
      <h2 id="toss-h" className="panel__title">Toss Call <InfoTip text="Call the toss before the first ball. A right call earns 10 divided by its chance, in points." /></h2>
      <p className="rules__note">Rarer calls pay more.</p>
      <fieldset className="call-row" disabled={locked}>
        <legend>Who wins the toss</legend>
        <div className="call-row__options">
          {info.teams.map((t) => (
            <button key={t} type="button" className="call-opt" data-team={teamSlug(t)} aria-pressed={toss.winner === t} onClick={() => pick('winner', t)}>
              <span className="call-opt__label">{teamCode(t)}</span>
              <span className="call-opt__odds">{Math.round(WINNER_CHANCE * 100)}% · +{winnerPoints()}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="call-row" disabled={locked}>
        <legend>The winner chooses to</legend>
        <div className="call-row__options">
          {DECISIONS.map((d) => (
            <button key={d.id} type="button" className="call-opt" aria-pressed={toss.decision === d.id} onClick={() => pick('decision', d.id)}>
              <span className="call-opt__label">{d.label}</span>
              <span className="call-opt__odds">
                {Math.round(decisionShare(tossData, d.id) * 100)}% · +{decisionPoints(tossData, d.id)}
              </span>
            </button>
          ))}
        </div>
      </fieldset>
    </section>
  );
}

function PlayerSelect({ id, label, value, info, locked, onChange, taken }) {
  return (
    <div className="join">
      <label className="join__label" htmlFor={id}>{label}</label>
      <select id={id} className="field" value={value ?? ''} disabled={locked} onChange={(e) => onChange(e.target.value)}>
        <option value="">Not chosen</option>
        {info.teams.map((t) => (
          <optgroup key={t} label={t}>
            {(info.players[t] ?? []).map((p) => (
              <option key={p} value={p} disabled={p === taken}>{shortName(p)}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

function StarPicksForm({ info, star, locked, onChange }) {
  return (
    <section className="panel" aria-labelledby="star-h">
      <h2 id="star-h" className="panel__title">Star Picks <InfoTip text={`They score from the real match: 1 per run, bonus for fours, sixes, 30 and 50, 25 per wicket, 8 per catch, run-out or stumping. The captain earns ${MULTIPLIER.captain}x, the vice-captain ${MULTIPLIER.vice}x.`} /></h2>
      <ul className="bullets">
        <li>Pick a captain ({MULTIPLIER.captain}x) and a vice-captain ({MULTIPLIER.vice}x)</li>
        <li>They score from the real match</li>
      </ul>
      <PlayerSelect id="star-c" label={`Captain (${MULTIPLIER.captain}x)`} value={star.captain} taken={star.vice} info={info} locked={locked} onChange={(n) => onChange(chooseStar(star, 'captain', n))} />
      <PlayerSelect id="star-v" label={`Vice-captain (${MULTIPLIER.vice}x)`} value={star.vice} taken={star.captain} info={info} locked={locked} onChange={(n) => onChange(chooseStar(star, 'vice', n))} />
    </section>
  );
}

/** Seconds left of the pre-match window, ticking once a second. */
function useLeft(createdAt, now, enabled) {
  const [left, setLeft] = useState(() => (enabled ? prematchLeft(createdAt, now()) : 0));
  useEffect(() => {
    if (!enabled) return undefined;
    const tick = () => setLeft(prematchLeft(createdAt, now()));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [createdAt, now, enabled]);
  return left;
}

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Before the first ball: Toss Call, Star Picks and the start button. In a room the host can start
 * only once the pre-match window (counted from the room's creation) has passed; solo can skip it.
 */
export function PreMatch({ info, tossData, toss, star, onToss, onStar, room = null, onStart }) {
  const left = useLeft(room?.createdAt ?? 0, room?.now ?? Date.now, Boolean(room?.createdAt));
  const waiting = Boolean(room) && left > 0;
  const isHost = !room || room.isHost;
  return (
    <section className="prematch" aria-label="Pre-match">
      <header className="prematch__head">
        <span className="tape-bar" aria-hidden="true" />
        <h2 className="prematch__title">Pre-match</h2>
        <p className="rules__note">Calls lock when the match starts.</p>
      </header>
      <TossCall info={info} tossData={tossData} toss={toss} locked={false} onChange={onToss} />
      <StarPicksForm info={info} star={star} locked={false} onChange={onStar} />
      <section className="panel" aria-label="Start the match">
        {room && waiting && <p className="prematch__timer" role="timer">Pre-match window: <strong>{clock(left)}</strong> left</p>}
        {isHost ? (
          <button type="button" className="btn btn--primary btn--wide" disabled={waiting} onClick={onStart}>
            {room ? (waiting ? 'Start the match when the window ends' : 'Start the match') : 'Skip the wait and start the match'}
          </button>
        ) : (
          <p className="rules__note" role="status">{waiting ? 'The host can start the match when the pre-match window ends.' : 'Waiting for the host to start the match.'}</p>
        )}
      </section>
    </section>
  );
}

/** After the match starts: the real toss, and what your Toss Call earned. */
export function TossLine({ real, settled }) {
  if (!real) return null;
  return (
    <p className="tossline">
      <span className="tossline__tag">Toss</span>
      {real.winner} won and chose to {real.decision === 'bat' ? 'bat' : 'bowl'} first.
      {settled && settled.verdicts.length > 0 && (
        <strong> Your Toss Call: {settled.points > 0 ? `+${settled.points}` : '0'}</strong>
      )}
    </p>
  );
}
