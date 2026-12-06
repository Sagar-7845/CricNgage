import { useEffect, useRef } from 'react';
import { teamCode, teamSlug } from '../match/preferences.js';

/** The landing screen: the rivalry, the one-line pitch and two big ways in. */
export function HomeScreen({ onLive, onDemo, teams }) {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  return (
    <main className="home">
      <section className="hero" aria-labelledby="home-h">
        <div className="hero__inner">
          <p className="hero__kicker">IPL replay companion</p>
          <h1 id="home-h" className="hero__title" ref={headingRef} tabIndex={-1}>CricNgage</h1>
          <p className="hero__pitch">Watch the match with friends. Make your calls, play duels, climb the board.</p>
          {teams && (
            <p className="hero__versus" aria-label={teams.join(' versus ')}>
              <span data-team={teamSlug(teams[0])}><span className="team-dot" aria-hidden="true" />{teamCode(teams[0])}</span>
              <span className="hero__v">v</span>
              <span data-team={teamSlug(teams[1])}><span className="team-dot" aria-hidden="true" />{teamCode(teams[1])}</span>
            </p>
          )}
        </div>
      </section>

      <div className="home__choices">
        <button type="button" className="choice choice--live" onClick={onLive}>
          <span className="choice__name">Live Match</span>
          <ul className="choice__points">
            <li>Real-time replay</li>
            <li>Rooms with friends</li>
            <li>Calls and duels</li>
          </ul>
          <span className="choice__cta">Start watching</span>
        </button>
        <button type="button" className="choice choice--demo" onClick={onDemo}>
          <span className="choice__tag">For reviewers</span>
          <span className="choice__name">Demo Tour</span>
          <ul className="choice__points">
            <li>Real IPL match, replayed</li>
            <li>4 simulated fans join you</li>
            <li>Jump to any stage</li>
          </ul>
          <span className="choice__cta">Take the 3-minute tour</span>
        </button>
      </div>

      <p className="home__credit">
        Ball-by-ball data from <a href="https://cricsheet.org" target="_blank" rel="noreferrer">Cricsheet</a>, ODC-By 1.0.
      </p>
    </main>
  );
}
