import { useEffect, useRef, useState } from 'react';
import { normalizeCode, CODE_LENGTH } from '../../rooms/code.js';
import { NICKNAME_MAX, cleanNickname } from '../../rooms/identity.js';
import { teamCode, teamSlug } from '../../match/preferences.js';

/** On the solo Match Room: make a room, or join one by code. Says so plainly if rooms are unavailable. */
export function RoomsPanel({ available, onCreate, onJoin }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  if (!available) {
    return (
      <section className="panel rooms-panel" aria-labelledby="rooms-h">
        <h3 id="rooms-h" className="solo__title">Rooms unavailable</h3>
        <p className="solo__text">Watching together needs an online connection that is not set up here. Everything else works on your own.</p>
      </section>
    );
  }

  function join(e) {
    e.preventDefault();
    const code = normalizeCode(text);
    if (!code) return setError(`A room code is ${CODE_LENGTH} letters and numbers.`);
    setError('');
    onJoin(code);
  }

  return (
    <section className="panel rooms-panel" aria-labelledby="rooms-h">
      <h3 id="rooms-h" className="solo__title">Watch with friends</h3>
      <p className="solo__text">Make a room, share the link, and everyone sees the same ball, with chat and a leaderboard.</p>
      <button type="button" className="btn btn--primary btn--wide" onClick={onCreate}>Create a room</button>
      <form className="join" onSubmit={join}>
        <label className="join__label" htmlFor="join-code">Have a code?</label>
        <div className="join__row">
          <input
            id="join-code"
            className="field"
            value={text}
            onChange={(e) => setText(e.target.value.toUpperCase())}
            placeholder="ABC234"
            maxLength={CODE_LENGTH + 1}
            autoCapitalize="characters"
            autoComplete="off"
            aria-describedby={error ? 'join-err' : undefined}
          />
          <button type="submit" className="btn btn--ghost">Join</button>
        </div>
        {error && <p id="join-err" className="field-error" role="alert">{error}</p>}
      </form>
    </section>
  );
}

/** Nickname and the team you back, before creating or joining a room. */
export function ProfileScreen({ intent, code, nickname, team, teams, busy, error, onSubmit, onCancel }) {
  const [name, setName] = useState(nickname);
  const [pick, setPick] = useState(team);
  const headingRef = useRef(null);
  useEffect(() => headingRef.current?.focus(), []);
  const ready = cleanNickname(name).length > 0 && pick;

  return (
    <main className="screen profile">
      <header className="contest__head">
        <span className="tape-bar" aria-hidden="true" />
        <p className="start__kicker">{intent === 'create' ? 'New room' : `Room ${code}`}</p>
        <h1 className="contest__title" ref={headingRef} tabIndex={-1}>{intent === 'create' ? 'Who are you?' : 'Join the room'}</h1>
      </header>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) onSubmit({ nickname: cleanNickname(name), team: pick });
        }}
      >
        <label className="join__label" htmlFor="nick">Nickname</label>
        <input id="nick" className="field" value={name} maxLength={NICKNAME_MAX} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        <fieldset className="picker__teams">
          <legend className="join__label">The team you back</legend>
          {teams.map((t) => (
            <button
              key={t}
              type="button"
              className="picker__team"
              data-team={teamSlug(t)}
              aria-pressed={pick === t}
              onClick={() => setPick(t)}
            >
              <span className="team-dot" aria-hidden="true" />
              <span className="picker__code">{teamCode(t)}</span>
              <span className="picker__name">{t}</span>
            </button>
          ))}
        </fieldset>
        {error && <p className="field-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn--primary btn--wide" disabled={!ready || busy}>
          {busy ? 'One moment' : intent === 'create' ? 'Create room' : 'Join room'}
        </button>
        <button type="button" className="btn btn--ghost btn--wide" onClick={onCancel}>Back</button>
      </form>
    </main>
  );
}
