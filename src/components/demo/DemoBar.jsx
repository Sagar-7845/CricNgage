import { useId, useState } from 'react';
import { IconExit, IconRestart, IconTimeline, IconTour } from '../icons.jsx';
import { InfoTip } from '../InfoTip.jsx';

/**
 * The Demo Tour controls, a slim sticky bar: stage chips, a switch for simulated reviews, icon
 * buttons (start or skip tour, restart, exit) and a collapsible Timeline drawer with the scrubber
 * and markers for wickets, reviews and matchup moments.
 *  stages   [{ id, label, position }]      current   the stage id to highlight
 *  markers  [{ type, position, text }]      position  events shown so far, of `total`
 */
export function DemoBar({ stages, current, onStage, markers, total, position, onSeek, readout, tourOn, onTour, onRestart, onExit, simulated, onSimulated }) {
  const [draft, setDraft] = useState(null);
  const [drawer, setDrawer] = useState(false);
  const drawerId = useId();
  const value = draft ?? position;
  const commit = () => {
    if (draft === null) return;
    onSeek(draft);
    setDraft(null);
  };
  const prev = [...markers].reverse().find((m) => m.position < position);
  const next = markers.find((m) => m.position > position);
  const tourLabel = tourOn ? 'Skip tour' : 'Start tour';

  return (
    <section className="demobar" aria-label="Demo Tour">
      <div className="demobar__row">
        <span className="demobar__tag">Demo</span>
        <nav className="demobar__stages" aria-label="Match stages">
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
        <div className="demobar__tools">
          <span className="switch-wrap">
            <button type="button" role="switch" aria-checked={simulated} className="switch" onClick={onSimulated}>
              <span className="switch__track" aria-hidden="true"><span className="switch__thumb" /></span>
              <span className="switch__label">Simulated reviews</span>
            </button>
            <InfoTip text="This match has no DRS reviews, so 4 simulated ones are added. They never change the real ball-by-ball log." label="About simulated reviews" />
          </span>
          <button type="button" className="icon-btn" data-tip={tourLabel} aria-label={tourLabel} aria-pressed={tourOn} onClick={onTour}><IconTour /></button>
          <button type="button" className="icon-btn" data-tip="Restart" aria-label="Restart" onClick={onRestart}><IconRestart /></button>
          <button type="button" className="icon-btn" data-tip="Exit demo" aria-label="Exit demo" onClick={onExit}><IconExit /></button>
          <button type="button" className="demobar__timeline-btn" aria-expanded={drawer} aria-controls={drawerId} onClick={() => setDrawer((d) => !d)}>
            <IconTimeline size={20} />
            <span className="demobar__timeline-label">Timeline</span>
          </button>
        </div>
      </div>

      {drawer && (
        <div className="scrub" id={drawerId}>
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
          <p className="scrub__readout">{readout}</p>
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
      )}
    </section>
  );
}
