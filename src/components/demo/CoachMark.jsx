import { useEffect, useRef } from 'react';

/**
 * A short coach mark for the guided tour. It sits in the browser's top layer (like the verdict
 * pop-up) so it stays above call sheets; while a sheet is open it is read-only until the sheet closes.
 */
export function CoachMark({ step, index, count, waiting, onNext, onBack, onSkip }) {
  const layer = useRef(null);
  const canPop = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
  const id = step?.id;
  useEffect(() => {
    const el = layer.current;
    if (!el || !canPop) return;
    if (el.matches(':popover-open')) el.hidePopover();
    el.showPopover();
  }, [id, canPop]);
  if (!step) return null;
  return (
    <aside ref={layer} className={`coach${canPop ? '' : ' coach--plain'}`} {...(canPop ? { popover: 'manual' } : {})} aria-label="Guided tour">
      <p className="coach__step">Step {index + 1} of {count}</p>
      <h2 className="coach__title">{step.title}</h2>
      <p className="coach__text">{step.text}</p>
      {waiting && <p className="coach__wait">Lock or close the call to continue.</p>}
      <div className="coach__actions">
        <button type="button" className="btn btn--primary btn--s" disabled={waiting} onClick={onNext}>{step.last ? 'Finish' : 'Next'}</button>
        {index > 0 && <button type="button" className="btn btn--ghost btn--s" disabled={waiting} onClick={onBack}>Back</button>}
        <button type="button" className="btn btn--ghost btn--s" onClick={onSkip}>Skip tour</button>
      </div>
    </aside>
  );
}
