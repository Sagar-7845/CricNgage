import { useState } from 'react';

/**
 * The Demo Tour controls: a stage bar to jump between stages, and a timeline scrubber with
 * markers for wickets, reviews and matchup moments.
 *  stages   [{ id, label, position }]      current   the stage id to highlight
 *  markers  [{ type, position, text }]      position  events shown so far, of `total`
 */
export function DemoBar({ stages, current, onStage, markers, total, position, onSeek, readout, tourOn, onTour, onRestart, onExit, simulated, onSimulated }) {
  const [draft, setDraft] = useState(null);
  const value = draft ?? position;
  const commit = () => {
    if (draft === null) return;
    onSeek(draft);
    setDraft(null);
  };
  const prev = [...markers].reverse().find((m) => m.position < position);
  const next = markers.find((m) => m.position > position);

  return (
    <section className="demo" aria-label="Demo Tour">
      <div className="demo__top">
        <p className="demo__tag">Demo Tour</p>
        <div className="demo__actions">
          <button type="button" className="btn btn--ghost btn--s" onClick={onTour}>{tourOn ? 'Skip tour' : 'Start tour'}</button>
          <button type="button" className="btn btn--ghost btn--s" onClick={onRestart}>Restart</button>
          <button type="button" className="btn btn--ghost btn--s" onClick={onExit}>Exit</button>
        </div>
      </div>

      <div className="demo__sim">
        <button type="button" className="btn btn--ghost btn--s" aria-pressed={simulated} onClick={onSimulated}>
          Simulated reviews: {simulated ? 'On' : 'Off'}
        </button>
        <span className="rules__note">This match has no DRS reviews, so 4 simulated ones are added. They never change the real ball-by-ball log.</span>
      </div>

      <nav aria-label="Match stages">
        <ol className="stagebar">
          {stages.map((s) => (
            <li key={s.id}>
              <button type="button" className="stagebar__btn" aria-current={current === s.id ? 'step' : undefined} onClick={() => onStage(s.id)}>
                {s.label}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div className="scrub">
        <div className="scrub__track">
          <input
            type="range"
            className="scrub__input"
            min={0}
            max={total}
            step={1}
            value={value}
            aria-label="Match timeline"
            aria-valuetext={readout}
            onChange={(e) => setDraft(Number(e.target.value))}
            onPointerUp={commit}
            onKeyUp={commit}
            onBlur={commit}
          />
          <span className="scrub__marks" aria-hidden="true">
            {markers.map((m) => (
              <span key={`${m.type}-${m.position}`} className={`scrub__mark scrub__mark--${m.type}`} style={{ left: `${(m.position / total) * 100}%` }} />
            ))}
          </span>
        </div>
        <div className="scrub__row">
          <button type="button" className="btn btn--ghost btn--s" disabled={!prev} onClick={() => prev && onSeek(prev.position)}>
            {prev ? `Back: ${prev.text}` : 'No earlier marker'}
          </button>
          <button type="button" className="btn btn--ghost btn--s" disabled={!next} onClick={() => next && onSeek(next.position)}>
            {next ? `Next: ${next.text}` : 'No later marker'}
          </button>
        </div>
        <p className="scrub__legend">
          <span className="scrub__key scrub__key--wicket" />Wicket <span className="scrub__key scrub__key--review" />Review <span className="scrub__key scrub__key--matchup" />Matchup
        </p>
      </div>
    </section>
  );
}
