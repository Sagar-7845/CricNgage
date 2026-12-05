import { useEffect, useRef } from 'react';
import { shortName } from '../../match/cricsheet.js';
import { contestTitle, momentCopy } from './moments.js';

/** Frame a Matchup Duel as a real contest: choose to be the batter or the bowler. */
export function ContestSetup({ moment, real, onStart, onBack }) {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const batter = shortName(moment.batter);
  const bowler = shortName(moment.bowler);
  const copy = momentCopy(moment);

  return (
    <main className="screen contest">
      <header className="contest__head">
        <span className="tape-bar" aria-hidden="true" />
        <p className="start__kicker">Matchup Duel</p>
        <h1 className="contest__title" ref={headingRef} tabIndex={-1}>
          {contestTitle(moment)}
        </h1>
      </header>

      <section className="panel" aria-labelledby="why-h">
        <h2 id="why-h" className="panel__title">Why this contest</h2>
        {copy.lines.map((l) => (
          <p key={l}>{l}</p>
        ))}
        <p className="rules__note">
          In the real match so far: {batter} has {real.runs} off {real.balls} ball{real.balls === 1 ? '' : 's'} against {bowler}
          {real.dismissed ? `, and ${bowler} got ${batter} out (${real.dismissal}).` : '.'}
        </p>
      </section>

      <section className="panel" aria-labelledby="side-h">
        <h2 id="side-h" className="panel__title">Pick your side</h2>
        <p className="rules__note">
          It is a full hand cricket duel, so you swap roles after the first innings. {batter}&rsquo;s innings in your duel
          is compared with the real contest at the end.
        </p>
        <div className="btn-row">
          <button type="button" className="btn btn--primary" onClick={() => onStart('batter')}>
            Bat as {batter}
          </button>
          <button type="button" className="btn btn--primary" onClick={() => onStart('bowler')}>
            Bowl as {bowler}
          </button>
        </div>
        <button type="button" className="btn btn--ghost btn--wide" onClick={onBack}>
          Back to Match Room
        </button>
      </section>
    </main>
  );
}
