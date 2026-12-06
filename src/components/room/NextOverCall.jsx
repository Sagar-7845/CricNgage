import { useEffect, useState } from 'react';
import { CATEGORIES, callCount, callPoints } from '../../match/overCall.js';

/** Seconds left in a window, ticking four times a second. Calls onExpire once at zero. */
function useCountdown(window, onExpire) {
  const [now, setNow] = useState(() => Date.now());
  const id = window?.id;
  const openedAt = window?.openedAt;
  const seconds = window?.seconds;
  useEffect(() => {
    if (id === undefined) return undefined;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t >= openedAt + seconds * 1000) onExpire();
    };
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [id, openedAt, seconds, onExpire]);
  return window ? Math.max(0, Math.ceil((openedAt + seconds * 1000 - now) / 1000)) : 0;
}

const overName = (w) => `Over ${w.over + 1}`;

function Question({ cat, probs, choice, onChoose }) {
  return (
    <fieldset className="call-q">
      <legend>{cat.title}</legend>
      <div className="call-q__options">
        {cat.options.map((o) => {
          const p = probs[cat.id][o.id];
          return (
            <button
              key={o.id}
              type="button"
              className="call-opt"
              aria-pressed={choice === o.id}
              onClick={() => onChoose(cat.id, o.id)}
            >
              <span className="call-opt__label">{o.label}</span>
              <span className="call-opt__odds">{Math.round(p * 100)}% of overs</span>
              <span className="call-opt__pts">+{callPoints(p)} pts</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Next Over Call: the open window, locked calls, the latest verdicts, session points and history. */
export function NextOverCall({ calls, probs, onChoose, onExpire }) {
  const w = calls.window;
  const left = useCountdown(w, onExpire);
  const latest = calls.history[0];
  const older = calls.history.slice(1);

  return (
    <section className="panel call" aria-labelledby="call-h">
      <div className="call__head">
        <h2 id="call-h" className="panel__title">Next Over Call</h2>
        <p className="call__total">
          Session points <strong>{calls.total}</strong>
        </p>
      </div>

      {w ? (
        <div className="call__window">
          <div className="call__timer">
            <span className="call__secs" role="timer" aria-label={`${left} seconds left to call`}>{left}</span>
            <span className="call__secs-label">seconds to call {overName(w)}</span>
          </div>
          <div className="call__bar" aria-hidden="true">
            <span style={{ width: `${(left / w.seconds) * 100}%` }} />
          </div>
          <p className="rules__note">
            Replay is at 1x so the call is fair. Calls lock when the over starts. Tap an option again to take it back; skip any question you like.
          </p>
          {CATEGORIES.map((cat) => (
            <Question key={cat.id} cat={cat} probs={probs} choice={w.calls[cat.id]} onChoose={onChoose} />
          ))}
          <p className="call__count" aria-live="polite">
            {callCount(w.calls)} of 3 called
          </p>
        </div>
      ) : (
        <p className="game-area__empty">
          A 30-second window opens at the end of every over. Call the next over's runs, a wicket and a boundary. Each correct call earns 10 divided by its chance. Points only.
        </p>
      )}

      {calls.pending.map((p) => (
        <p key={p.id} className="call__locked">
          <strong>{overName(p)} locked.</strong>{' '}
          {CATEGORIES.filter((c) => p.calls[c.id]).map((c) => c.options.find((o) => o.id === p.calls[c.id]).label).join(', ')}. Settles when the over ends.
        </p>
      ))}

      {latest && (
        <div className="call__verdict" aria-live="polite">
          <p className="call__verdict-head">
            {overName(latest)}: went for {latest.runs}. {latest.points > 0 ? `You earned ${latest.points} points.` : 'No points this time.'}
          </p>
          <ul>
            {latest.verdicts.map((v) => (
              <li key={v.category} className={v.correct ? 'is-right' : 'is-wrong'}>
                {v.text} {v.correct ? `+${v.points}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      {older.length > 0 && (
        <details className="call__history">
          <summary>Recent calls</summary>
          <ul>
            {older.map((h) => (
              <li key={h.id}>
                <span>{overName(h)}, {h.runs} runs</span>
                <span>{h.verdicts.map((v) => (v.correct ? 'right' : 'wrong')).join(' / ')}</span>
                <strong>{h.points > 0 ? `+${h.points}` : '0'}</strong>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** A small prompt for screens other than the Match Room (or while a Play the over duel runs). */
export function CallPrompt({ calls, blocked, onOpenRoom }) {
  if (blocked && calls.skipped) {
    return (
      <p className="call-prompt" role="status">
        Next Over Call is closed while you play the over. It opens again at the end of the next over.
      </p>
    );
  }
  if (!blocked && calls.window && onOpenRoom) {
    return (
      <p className="call-prompt" role="status">
        <span>Next Over Call is open.</span>
        <button type="button" className="btn btn--ghost btn--s" onClick={onOpenRoom}>Make your call</button>
      </p>
    );
  }
  return null;
}
