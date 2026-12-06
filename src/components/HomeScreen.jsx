import { useEffect, useRef } from 'react';

/** The first screen: two clear ways in. */
export function HomeScreen({ onLive, onDemo }) {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  return (
    <main className="screen home">
      <header className="home__head">
        <span className="tape-bar" aria-hidden="true" />
        <h1 className="home__title" ref={headingRef} tabIndex={-1}>CricNgage</h1>
        <p className="home__sub">A companion for watching a cricket match with friends.</p>
      </header>
      <div className="home__choices">
        <button type="button" className="home__card home__card--live" onClick={onLive}>
          <span className="home__name">Live Match</span>
          <span className="home__desc">Follow the match in real time, make your calls and play with friends in a room.</span>
        </button>
        <button type="button" className="home__card home__card--demo" onClick={onDemo}>
          <span className="home__tag">For reviewers: see every stage in 3 minutes</span>
          <span className="home__name">Demo Tour</span>
          <span className="home__desc">A guided solo walkthrough of every feature, with a stage bar and a timeline to jump around the match.</span>
        </button>
      </div>
      <p className="room__credit">
        Ball-by-ball data from <a href="https://cricsheet.org" target="_blank" rel="noreferrer">Cricsheet</a>, ODC-By 1.0. A replay of a real match.
      </p>
    </main>
  );
}
