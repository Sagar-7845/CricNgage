import { useEffect, useRef } from 'react';
import { readAccuracy } from '../game/ai.js';
import { OverStrip } from './OverStrip.jsx';
import { ContestComparison } from './room/ContestComparison.jsx';
import { FlapBoard } from './SplitFlap.jsx';

function headline(result) {
  if (result.tie) return { title: 'Tied', sub: 'Scores level after both innings.', tone: 'tie' };
  const you = result.winner === 'player';
  const { kind, value } = result.margin;
  const sub =
    kind === 'runs'
      ? `by ${value} run${value === 1 ? '' : 's'}`
      : value > 0
        ? `chased it with ${value} ball${value === 1 ? '' : 's'} to spare`
        : 'chased it off the last ball';
  return { title: you ? 'You win' : 'AI wins', sub, tone: you ? 'win' : 'loss' };
}

function readVerdict(rate, total) {
  if (total === 0) return 'You did not give it anything to read.';
  if (rate >= 0.4) return 'You are readable. Mix up your numbers.';
  if (rate >= 0.25) return 'It had a decent read on you.';
  return 'It struggled to read you.';
}

/** Final result, both innings and the AI's read accuracy. */
export function ResultScreen({ match, reads, onRematch, onOpenSettings, onBack, contest = null }) {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const h = headline(match.result);
  const all = readAccuracy(reads);
  const batting = readAccuracy(reads.filter((r) => r.playerRole === 'bat'));
  const bowling = readAccuracy(reads.filter((r) => r.playerRole === 'bowl'));
  const pct = Math.round(all.rate * 100);

  return (
    <main className="screen result">
      <header className={`result__head result__head--${h.tone}`}>
        <span className={`tape-bar${h.tone === 'loss' ? ' tape-bar--leather' : ''}`} aria-hidden="true" />
        <h1 className="result__title" ref={headingRef} tabIndex={-1}>{h.title}</h1>
        <p className="result__sub">{h.sub}</p>
      </header>

      <section className="panel" aria-labelledby="card-h">
        <h2 id="card-h" className="panel__title">Scorecard</h2>
        {match.innings.map((inn, i) => (
          <div key={i} className="card-row">
            <div className="card-row__head">
              <span className="card-row__who">{inn.batter === 'player' ? 'You' : 'AI'}</span>
              <span className="card-row__score">
                {inn.runs}/{inn.out ? 1 : 0}
                <span className="card-row__balls"> ({inn.balls.length} ball{inn.balls.length === 1 ? '' : 's'})</span>
              </span>
            </div>
            <OverStrip balls={inn.balls} label={i === 0 ? '1st innings' : 'Chase'} compact />
          </div>
        ))}
      </section>

      {contest && <ContestComparison match={match} {...contest} />}

      <section className="panel read" aria-labelledby="read-h">
        <h2 id="read-h" className="panel__title">How well the AI read you</h2>
        <div className="read__big">
          <FlapBoard value={`${pct}%`} pad={4} size="l" label={`${pct} percent`} />
          <p className="read__count">
            Right on <strong>{all.correct}</strong> of <strong>{all.total}</strong> ball{all.total === 1 ? '' : 's'}
          </p>
        </div>
        <dl className="read__split">
          <div>
            <dt>While you batted</dt>
            <dd>{batting.correct} of {batting.total}</dd>
          </div>
          <div>
            <dt>While you bowled</dt>
            <dd>{bowling.correct} of {bowling.total}</dd>
          </div>
        </dl>
        <p className="read__verdict">{readVerdict(all.rate, all.total)} A blind guess is right about 17% of the time.</p>
      </section>

      <div className="result__actions">
        <button type="button" className="btn btn--primary btn--wide" onClick={onRematch}>Rematch</button>
        {onBack && (
          <button type="button" className="btn btn--ghost btn--wide" onClick={onBack}>
            Back to Match Room
          </button>
        )}
        <button type="button" className="btn btn--ghost btn--wide" aria-haspopup="dialog" onClick={onOpenSettings}>
          Settings
        </button>
        <p className="result__note">The AI keeps learning from your picks across duels. You can reset its memory in Settings.</p>
      </div>
    </main>
  );
}
