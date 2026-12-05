import { useEffect, useRef } from 'react';
import { shortName } from '../../match/cricsheet.js';
import { REPLAY_SPEEDS } from '../../match/feed.js';
import { ballOutcome, overs } from '../../match/stats.js';
import { FlapBoard } from '../SplitFlap.jsx';
import { momentCopy } from './moments.js';

const TICKER_BALLS = 8;

function formatDate(iso) {
  if (!iso) return '';
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function outcomeWord(ball) {
  const o = ballOutcome(ball);
  if (o === 'W') {
    const w = ball.wickets[0];
    return `OUT, ${shortName(w.playerOut)} ${w.kind}`;
  }
  if (o === '4' && ball.runs.batter === 4) return 'FOUR';
  if (o === '6' && ball.runs.batter === 6) return 'SIX';
  if (o === '0') return 'no run';
  if (/^\d+$/.test(o)) return `${o} run${o === '1' ? '' : 's'}`;
  return o.replace('wd', ' wide').replace('nb', ' no-ball').replace('lb', ' leg bye').replace(/(\d)b$/, '$1 bye');
}

function LiveBoard({ info, sb }) {
  if (!sb.started) {
    return (
      <section className="live" aria-label="Live scoreboard">
        <p className="live__teams">{info.teams.join(' v ')}</p>
        <p className="live__waiting">Not started. Press Play to start the replay.</p>
      </section>
    );
  }
  const b = sb.batter;
  const nb = sb.nonStriker;
  const bw = sb.bowler;
  return (
    <section className="live" aria-label="Live scoreboard">
      <div className="live__head">
        <span className="live__team">{sb.battingTeam}</span>
        <span className="live__innings">{sb.innings === 1 ? '1st innings' : 'Chase'}</span>
      </div>
      <div className="live__score">
        <FlapBoard value={sb.runs} pad={3} size="l" label={`${sb.runs} runs`} />
        <span className="live__wkts">/{sb.wickets}</span>
        <span className="live__overs">
          {sb.overs}
          <small> / {sb.maxOvers} ov</small>
        </span>
      </div>
      <dl className="live__rates">
        <div>
          <dt>Run rate</dt>
          <dd>{sb.runRate.toFixed(2)}</dd>
        </div>
        <div>
          <dt>Required</dt>
          <dd>{sb.requiredRate === null ? '–' : sb.requiredRate.toFixed(2)}</dd>
        </div>
        <div>
          <dt>Target</dt>
          <dd>{sb.target ?? '–'}</dd>
        </div>
      </dl>
      {sb.need !== null && !sb.inningsEnded && (
        <p className="live__need">
          {sb.battingTeam} need {sb.need} off {sb.ballsLeft} balls
        </p>
      )}
      {b && (
        <dl className="live__players">
          <div>
            <dt>Batter</dt>
            <dd>
              <strong>{shortName(b.name)}</strong> {b.runs} ({b.balls}){b.out ? ' out' : ''}
              {nb && (
                <span className="live__partner">
                  {' '}· {shortName(nb.name)} {nb.runs} ({nb.balls})
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt>Bowler</dt>
            <dd>
              <strong>{shortName(bw.name)}</strong> {bw.wickets}/{bw.runs} ({overs(bw.legalBalls)})
            </dd>
          </div>
        </dl>
      )}
      {sb.matchOver && <p className="live__result">{sb.result}</p>}
    </section>
  );
}

function ReplayControls({ feed, status }) {
  const pct = (status.position / status.total) * 100;
  return (
    <section className="replay" aria-label="Replay controls">
      <div className="replay__row">
        {status.finished ? (
          <span className="replay__done">Replay finished</span>
        ) : (
          <button
            type="button"
            className="btn btn--primary replay__play"
            onClick={() => (status.playing ? feed.pause() : feed.play())}
          >
            {status.playing ? 'Pause' : status.position === 0 ? 'Play' : 'Resume'}
          </button>
        )}
        <div className="replay__speeds" role="group" aria-label="Replay speed">
          {REPLAY_SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              className="replay__speed"
              aria-pressed={status.speed === s}
              onClick={() => feed.setSpeed(s)}
            >
              {s}x
            </button>
          ))}
        </div>
      </div>
      <div className="replay__progress" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </div>
    </section>
  );
}

function Ticker({ events }) {
  const balls = [];
  for (let i = events.length - 1; i >= 0 && balls.length < TICKER_BALLS; i--) {
    if (events[i].type === 'ball') balls.push(events[i]);
  }
  if (balls.length === 0) return null;
  const last = balls[0];
  return (
    <section className="ticker" aria-label="Ball by ball">
      <p className="ticker__line">
        <span className="ticker__label">{last.label}</span> {shortName(last.bowler)} to {shortName(last.batter)},{' '}
        <strong>{outcomeWord(last)}</strong>
      </p>
      <ol className="ticker__balls">
        {balls.map((b) => {
          const o = ballOutcome(b);
          const tone = o === 'W' ? 'out' : b.runs.batter === 6 ? 'six' : b.runs.batter === 4 ? 'four' : 'runs';
          return (
            <li key={b.seq} className={`ticker__ball ticker__ball--${tone}`}>
              <span className="ticker__over">{b.label}</span>
              <span className="ticker__out">{o}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function MomentCard({ moment, primary, onAct, onDismiss }) {
  const copy = momentCopy(moment);
  return (
    <article className={`moment moment--${moment.type}${primary ? ' moment--primary' : ''}`}>
      <p className="moment__kicker">{copy.kicker}</p>
      <h3 className="moment__title">{copy.title}</h3>
      {primary && copy.lines.map((l) => <p key={l} className="moment__line">{l}</p>)}
      <div className="moment__actions">
        <button type="button" className={`btn ${primary ? 'btn--primary' : 'btn--ghost'} btn--s`} onClick={() => onAct(moment)}>
          {copy.action}
        </button>
        <button type="button" className="btn btn--ghost btn--s" onClick={() => onDismiss(moment)}>
          Not now
        </button>
      </div>
    </article>
  );
}

/** Home screen: live scoreboard, replay controls, ticker, moments and the solo duel. */
export function MatchRoom({ feed, info, sb, events, status, moments, onMoment, onDismiss, onSolo, onOpenSettings, announce }) {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <main className="screen room">
      <header className="room__head">
        <h1 className="room__title" ref={headingRef} tabIndex={-1}>
          <span className="tape-tag">Match Room</span>
        </h1>
        <button type="button" className="btn btn--ghost btn--s" aria-haspopup="dialog" onClick={onOpenSettings}>
          Settings
        </button>
      </header>

      <div className="replay-banner">
        <span className="replay-banner__tag">Replay of a real match</span>
        <span className="replay-banner__meta">
          {info.event}
          {info.matchNumber ? `, match ${info.matchNumber}` : ''} · {formatDate(info.date)}
          {info.venue ? ` · ${info.venue}` : ''}
        </span>
      </div>

      <LiveBoard info={info} sb={sb} />
      <ReplayControls feed={feed} status={status} />
      <Ticker events={events} />

      <section className="game-area" aria-labelledby="moments-h">
        <h2 id="moments-h" className="panel__title">Moments</h2>
        {moments.length === 0 ? (
          <p className="game-area__empty">
            Moments appear here when a big bowler-batter contest starts, the game goes quiet, or the innings breaks.
          </p>
        ) : (
          moments.map((m, i) => (
            <MomentCard key={m.id} moment={m} primary={i === 0} onAct={onMoment} onDismiss={onDismiss} />
          ))
        )}

        <div className="solo">
          <div>
            <h3 className="solo__title">Solo duel</h3>
            <p className="solo__text">Six balls, one wicket, against the AI. Any time.</p>
          </div>
          <button type="button" className="btn btn--ghost btn--s" onClick={onSolo}>
            Play solo
          </button>
        </div>
      </section>

      <p className="room__credit">
        Ball-by-ball data from <a href="https://cricsheet.org" target="_blank" rel="noreferrer">Cricsheet</a>, ODC-By 1.0.
      </p>

      <p className="sr-only" aria-live="polite">{announce}</p>
    </main>
  );
}
