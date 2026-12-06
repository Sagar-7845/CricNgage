import { callCount, callPoints, callSummary, categoriesFor } from '../../match/overCall.js';
import { CallChip } from '../call/CallChip.jsx';
import { CallSheet } from '../call/CallSheet.jsx';

const overName = (w) => `Over ${w.over + 1}`;

/** One question as a compact row of options, each with its chance and the points it pays. */
function CallRow({ cat, probs, choice, onChoose }) {
  const grid = cat.options.length > 3; // the four death-over bands sit in a 2 by 2 grid
  return (
    <fieldset className="call-row">
      <legend>{cat.title}</legend>
      <div className={`call-row__options${grid ? ' call-row__options--grid' : ''}`}>
        {cat.options.map((o) => {
          const p = probs[cat.id][o.id];
          return (
            <button key={o.id} type="button" className="call-opt" aria-pressed={choice === o.id} onClick={() => onChoose(cat.id, o.id)}>
              <span className="call-opt__label">{o.label}</span>
              <span className="call-opt__odds">
                {Math.round(p * 100)}% · +{callPoints(p)}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** The bottom sheet that opens when an over ends. Locking, or the countdown, closes it. */
/** The questions of a Next Over Call window: the odds in `w.probs` are for this over's context. */
export function NextOverRows({ w, probs, onChoose }) {
  return (
    <div className="call-rows">
      {categoriesFor(w.kind).map((cat) => (
        <CallRow key={cat.id} cat={cat} probs={w.probs ?? probs} choice={w.calls[cat.id]} onChoose={onChoose} />
      ))}
    </div>
  );
}

export function NextOverCallSheet({ calls, probs, onChoose, onLock, onExpire, hidden = false }) {
  const w = hidden ? null : calls.window; // `hidden`: the Death over sheet shows these rows instead
  const n = w ? callCount(w.calls) : 0;
  return (
    <CallSheet
      window={w}
      title={w ? `Call ${overName(w).toLowerCase()}` : ''}
      subtitle="Replay is at 1x. Tap again to take a call back."
      onExpire={onExpire}
      onClose={onLock}
      action={{ label: n > 0 ? `Lock my calls (${n})` : 'No calls this over', variant: n > 0 ? 'primary' : 'ghost', onClick: onLock }}
    >
      {w && <NextOverRows w={w} probs={probs} onChoose={onChoose} />}
    </CallSheet>
  );
}

/** The "Calls locked" chip for the scoreboard while the called over is in play. */
export function LockedCallsChip({ calls, probs }) {
  const items = calls.pending.flatMap((p) =>
    callSummary(p.calls, p.probs ?? probs, p.kind).map((s) => ({ key: `${p.id}-${s.category}`, title: `${overName(p)}: ${s.title}`, label: s.label, points: s.points })),
  );
  return <CallChip items={items} />;
}

/** Recent calls and session points, tucked away in a collapsible section. */
export function CallsLog({ calls, open = false }) {
  return (
    <details className="calls-log" open={open || undefined}>
      <summary>
        <span>Calls</span>
        <span className="calls-log__total">
          Session points <strong>{calls.total}</strong>
        </span>
      </summary>
      {calls.history.length === 0 ? (
        <p className="game-area__empty">
          A call window opens at the end of every over: call the next over's runs, a wicket and a boundary. A right call earns 10 divided by its chance. Points only.
        </p>
      ) : (
        <ul className="calls-log__list">
          {calls.history.map((h) => (
            <li key={h.id}>
              <p className="calls-log__head">
                <span>Over {h.over + 1}, went for {h.runs}</span>
                <strong>{h.points > 0 ? `+${h.points}` : '0'}</strong>
              </p>
              <ul>
                {h.verdicts.map((v) => (
                  <li key={v.category} className={v.correct ? 'is-right' : 'is-wrong'}>
                    {v.text}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

/** A small note while a duel is on: no call window opens then. */
export function CallPrompt({ calls, blocked }) {
  if (!blocked || !calls.skipped) return null;
  return (
    <p className="call-prompt" role="status">
      Calls are closed while you play a duel. They open again at the next call window.
    </p>
  );
}
