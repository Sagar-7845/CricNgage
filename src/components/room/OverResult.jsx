import { useEffect, useRef } from 'react';
import { shortName } from '../../match/cricsheet.js';
import { overInnings, realOver, settleOver } from '../../match/over.js';
import { OverStrip } from '../OverStrip.jsx';
import { Burst } from '../celebrate/Burst.jsx';
import { claimText } from './PlayOverSetup.jsx';
import { ReplayControls, Ticker } from './ReplayParts.jsx';

const line = (runs, balls, out) => `${runs} off ${balls}${out ? ', out' : ''}`;

function verdictCopy(role, verdict, duel, real, names) {
  const { batter, bowler } = names;
  if (role === 'bowler') {
    if (verdict.reason === 'wicket') return `You took the wicket. ${batter} scored ${real.runs} off ${bowler} in the real over.`;
    if (verdict.result === 'win') return `You conceded ${duel.runs}; ${batter} scored ${real.runs} off ${bowler} in the real over.`;
    if (verdict.result === 'level') return `You both went for ${duel.runs}, and no wicket.`;
    return `You conceded ${duel.runs}; ${batter} scored only ${real.runs} off ${bowler} in the real over.`;
  }
  if (verdict.reason === 'out') return `You were out. ${batter} ${real.out ? 'was dismissed' : 'scored ' + real.runs} in the real over.`;
  if (verdict.result === 'win') return `You scored ${duel.runs} without getting out; the real ${batter} scored ${real.runs}.`;
  if (verdict.result === 'level') return `You both scored ${duel.runs}.`;
  return `You scored ${duel.runs}; the real ${batter} scored ${real.runs}.`;
}

/** Verdict on a played over, waiting for the real over to finish if it has not. */
export function OverResult({ duelMatch, moment, role, events, feed, status, challenge, claimResult, points, pointsNote, onAgain, onBack }) {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const duel = overInnings(duelMatch);
  const real = realOver(events, moment);
  const batter = shortName(moment.batter);
  const bowler = shortName(moment.bowler);
  const youName = role === 'batter' ? batter : bowler;
  const opponent = challenge?.opponentName ?? (challenge?.responder === 'friend' ? 'Your friend' : 'The AI');
  const verdict = real.finished ? settleOver(role, duel, real) : null;

  let title;
  let sub;
  if (claimResult) {
    title = claimResult.winner === 'you' ? 'You win the challenge' : `${opponent} wins`;
    sub = `${claimResult.met ? 'Claim met' : 'Claim missed'}: ${claimText(challenge.kind, challenge.final, batter)}`;
  } else if (verdict) {
    title = { win: 'You win', level: 'Level', loss: 'You lose' }[verdict.result];
    sub = `${bowler} vs ${batter}, over ${moment.over + 1}`;
  } else {
    title = 'Waiting for the real over';
    sub = `${bowler} vs ${batter}, over ${moment.over + 1}`;
  }

  const tone = claimResult ? (claimResult.winner === 'you' ? 'win' : 'loss') : verdict ? { win: 'win', level: 'tie', loss: 'loss' }[verdict.result] : 'tie';

  return (
    <main className="screen result">
      {(tone === 'win' || tone === 'loss') && (
        <Burst
          key={`${tone}-${title}`}
          kind={tone}
          points={tone === 'win' ? (claimResult ? claimResult.points : 10) : 0}
          team={role === 'bowler' ? moment.bowlingTeam : moment.battingTeam}
          seed={title}
        />
      )}
      <header className={`result__head result__head--${tone}`}>
        <span className={`tape-bar${tone === 'loss' ? ' tape-bar--leather' : ''}`} aria-hidden="true" />
        <h1 className="result__title" ref={headingRef} tabIndex={-1} aria-live="polite">{title}</h1>
        <p className="result__sub">{sub}</p>
      </header>

      <section className="panel" aria-labelledby="your-over-h">
        <h2 id="your-over-h" className="panel__title">Your over as {youName}</h2>
        <div className="card-row__head">
          <span className="card-row__who">{role === 'bowler' ? 'Conceded' : 'Scored'}</span>
          <span className="card-row__score">
            {duel.runs}/{duel.out ? 1 : 0}
            <span className="card-row__balls"> ({duel.balls.length} ball{duel.balls.length === 1 ? '' : 's'})</span>
          </span>
        </div>
        <OverStrip balls={duel.balls} size={duel.maxBalls} label="Your over" compact />
      </section>

      {claimResult && (
        <section className="panel" aria-labelledby="claim-h">
          <h2 id="claim-h" className="panel__title">The challenge</h2>
          <p className="claim__text">{claimText(challenge.kind, challenge.final, batter)}</p>
          <p>
            {claimResult.met ? 'Met' : 'Missed'}: your over made {duel.runs}.{' '}
            <strong>{claimResult.winner === 'you' ? 'You' : opponent}</strong> earn{claimResult.winner === 'you' ? '' : 's'}{' '}
            <strong>{claimResult.points}</strong> points.
          </p>
          <p className="rules__note">
            {pointsNote ?? `Points so far: You ${points.you} · Opponent ${points.opponent}`}
          </p>
        </section>
      )}

      {!real.finished && (
        <section className="panel waiting" aria-labelledby="wait-h" aria-live="polite">
          <h2 id="wait-h" className="panel__title">Waiting for the real over</h2>
          <p>
            {real.legalBalls} of {real.expectedBalls} ball{real.expectedBalls === 1 ? '' : 's'} bowled.
            {status.playing ? '' : ' The replay is paused.'}
          </p>
          <Ticker events={real.balls} label="The real over so far" />
          {!status.finished && feed.play && <ReplayControls feed={feed} status={status} />}
        </section>
      )}

      {real.finished && (
        <section className="panel compare" aria-labelledby="compare-h">
          <h2 id="compare-h" className="panel__title">{bowler} vs {batter}: duel v reality</h2>
          <dl className="compare__grid">
            <div>
              <dt>Your over as {youName}</dt>
              <dd className={duel.out && role === 'batter' ? 'is-out' : ''}>{line(duel.runs, duel.balls.length, duel.out)}</dd>
            </div>
            <div>
              <dt>Real over: {batter} v {bowler}</dt>
              <dd className={real.out ? 'is-out' : ''}>{line(real.runs, real.ballsFaced, real.out)}</dd>
            </div>
          </dl>
          {!claimResult && verdict && (
            <p className="compare__line">{verdictCopy(role, verdict, { runs: duel.runs }, real, { batter, bowler })}</p>
          )}
          {claimResult && verdict && (
            <p className="compare__line">
              For comparison: {verdict.result === 'win' ? 'you beat' : verdict.result === 'level' ? 'you matched' : 'you did not match'} the real over.
            </p>
          )}
        </section>
      )}

      <div className="result__actions">
        <button type="button" className="btn btn--primary btn--wide" onClick={onAgain}>Play the over again</button>
        <button type="button" className="btn btn--ghost btn--wide" onClick={onBack}>Back to match</button>
      </div>
    </main>
  );
}
