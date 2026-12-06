import { useEffect, useId, useRef, useState } from 'react';

/** Whole seconds left until `openedAt + seconds`, ticking four times a second. Calls onExpire once at zero. */
export function useCountdown(window, onExpire) {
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

const RADIUS = 24;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** A countdown ring: the arc drains as time runs out, with the seconds in the middle. */
export function CountdownRing({ left, total }) {
  const fraction = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  return (
    <span className="ring" role="timer" aria-label={`${left} seconds left`}>
      <svg viewBox="0 0 56 56" aria-hidden="true">
        <circle className="ring__track" cx="28" cy="28" r={RADIUS} />
        <circle
          className="ring__arc"
          cx="28"
          cy="28"
          r={RADIUS}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
        />
      </svg>
      <span className="ring__secs">{left}</span>
    </span>
  );
}

/**
 * A timed call as a bottom sheet (native <dialog>): a title, a countdown ring, content and one
 * primary action. Built to be reused by any timed call feature (Next Over Call, DRS Call, Captain's Call).
 *
 *  window       { id, openedAt, seconds } while open, otherwise null
 *  onExpire     the countdown reached zero
 *  onClose      closed by Escape or a tap on the backdrop
 *  action       { label, onClick, variant?, disabled? } the primary button
 *  dismissible  false: Escape and a tap outside do nothing (DRS Call: the window ends at its lock, not before)
 */
export function CallSheet({ window, title, subtitle, onExpire, onClose, action, dismissible = true, children }) {
  const ref = useRef(null);
  const titleId = useId();
  const open = Boolean(window);
  const left = useCountdown(window, onExpire);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sheet sheet--call"
      aria-labelledby={titleId}
      onClose={dismissible ? onClose : undefined}
      onCancel={dismissible ? undefined : (e) => e.preventDefault()}
      onClick={(e) => {
        if (dismissible && e.target === ref.current) onClose();
      }}
    >
      <div className="sheet__body call-sheet">
        {open && (
          <>
            <header className="call-sheet__head">
              <CountdownRing left={left} total={window.seconds} />
              <div>
                <h2 id={titleId} className="call-sheet__title">{title}</h2>
                {subtitle && <p className="call-sheet__sub">{subtitle}</p>}
              </div>
            </header>
            {children}
            <button
              type="button"
              className={`btn btn--wide ${action.variant === 'ghost' ? 'btn--ghost' : 'btn--primary'}`}
              disabled={action.disabled}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
