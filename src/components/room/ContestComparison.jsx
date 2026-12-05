import { shortName } from '../../match/cricsheet.js';
import { compareContest } from '../../match/compare.js';

const line = (s) => `${s.runs} off ${s.balls}${s.out ? ', out' : ''}`;

/** Your duel against the real contest, side by side. Live: updates as the replay moves on. */
export function ContestComparison({ match, playerSide, real, finished }) {
  const c = compareContest({ duelMatch: match, playerSide, real, finished });
  const batter = shortName(real.batter);
  const bowler = shortName(real.bowler);
  return (
    <section className="panel compare" aria-labelledby="compare-h">
      <h2 id="compare-h" className="panel__title">
        {bowler} vs {batter}: duel v reality
      </h2>
      <dl className="compare__grid">
        <div>
          <dt>{batter} in your duel</dt>
          <dd className={c.duel.out ? 'is-out' : ''}>{line(c.duel)}</dd>
        </div>
        <div>
          <dt>{batter} v {bowler}, real match{finished ? '' : ' so far'}</dt>
          <dd className={c.real.out ? 'is-out' : ''}>{line(c.real)}</dd>
        </div>
      </dl>
      {c.lines.map((l) => (
        <p key={l} className="compare__line">{l}</p>
      ))}
      {!finished && <p className="read__verdict">The replay is still running, so the real side can change.</p>}
    </section>
  );
}
