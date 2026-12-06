import { useEffect, useRef } from 'react';
import { teamCode, teamSlug } from '../../match/preferences.js';

/** First visit to the Match Room: choose which of the two teams you support. Remembered. */
export function TeamPicker({ info, onPick }) {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <main className="screen picker">
      <header className="picker__head">
        <span className="tape-bar" aria-hidden="true" />
        <p className="start__kicker">Your side</p>
        <h1 className="picker__title" ref={headingRef} tabIndex={-1}>
          Who are you backing?
        </h1>
        <p className="rules__note">
          Your team sets your accent colour and your role in Play the over.
        </p>
      </header>

      <div className="picker__teams">
        {info.teams.map((team) => (
          <button key={team} type="button" className="picker__team" data-team={teamSlug(team)} onClick={() => onPick(team)}>
            <span className="team-dot" aria-hidden="true" />
            <span className="picker__code">{teamCode(team)}</span>
            <span className="picker__name">{team}</span>
          </button>
        ))}
      </div>

      <p className="replay-banner__tag picker__tag">Replay of a real match</p>
    </main>
  );
}
