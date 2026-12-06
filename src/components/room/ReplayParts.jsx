import { shortName } from '../../match/cricsheet.js';
import { REPLAY_SPEEDS } from '../../match/feed.js';
import { ballOutcome } from '../../match/stats.js';

const TICKER_BALLS = 8;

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

/** Play or pause the replay, and its speed. */
export function ReplayControls({ feed, status, speedLocked = false }) {
  const pct = (status.position / status.total) * 100;
  // In a room only the host steers the replay; everyone else just follows it.
  if (status.canControl === false) {
    return (
      <section className="replay" aria-label="Replay">
        <div className="replay__row">
          <span className="replay__done">{status.finished ? 'Replay finished' : status.playing ? `Playing at ${status.speed}x` : 'Paused'}</span>
          <span className="replay__follow">The host controls the replay</span>
        </div>
        <div className="replay__progress" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>
      </section>
    );
  }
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
          {(feed.speeds ?? REPLAY_SPEEDS).map((s) => (
            <button
              key={s}
              type="button"
              className="replay__speed"
              aria-pressed={status.speed === s}
              disabled={speedLocked && s !== 1}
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

/** The last few balls as chips, with a line for the latest. */
export function Ticker({ events, label = 'Ball by ball' }) {
  const balls = [];
  for (let i = events.length - 1; i >= 0 && balls.length < TICKER_BALLS; i--) {
    if (events[i].type === 'ball') balls.push(events[i]);
  }
  if (balls.length === 0) return null;
  const last = balls[0];
  return (
    <section className="ticker" aria-label={label}>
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

