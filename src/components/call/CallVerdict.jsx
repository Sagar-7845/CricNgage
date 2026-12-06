import { Suspense, lazy, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { useFx } from '../../fx/fx.js';

const Celebration = lazy(() => import('../celebrate/Celebration.jsx').then((m) => ({ default: m.Celebration })));

export const VERDICT_MS = 4000;

/**
 * A short verdict pop-up for any call feature: each call won or lost with its points, and a
 * total. A win gives a brief floodlight flash; losses are muted red. Dismisses itself after
 * `autoDismissMs`, or on a tap (a tap needs the page free: while a call sheet is open it simply
 * auto-dismisses). Not modal: it never traps focus.
 *
 *  verdict  { id, title, subtitle?, rows: [{ key, label, text, won, points, crowd?, result?, detail? }], total, anyWon, notes? }
 *           result: replaces Won or Lost (for example Beat); detail: extra lines under the label; notes: lines under the total
 *           crowd: { right, total } shows how many others got that call right (rooms)
 */
export function CallVerdict({ verdict, onDismiss, autoDismissMs = VERDICT_MS, team }) {
  const { motionOff } = useFx();
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const id = verdict?.id;
  useEffect(() => {
    if (id === undefined) return undefined;
    const timer = setTimeout(() => dismiss.current(), autoDismissMs);
    return () => clearTimeout(timer);
  }, [id, autoDismissMs]);

  // Show in the browser's top layer so it sits above an open call sheet and its dimmed backdrop.
  const layer = useRef(null);
  const canPop = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
  useEffect(() => {
    const el = layer.current;
    if (!el || !canPop) return;
    if (el.matches(':popover-open')) el.hidePopover();
    el.showPopover();
  }, [id, canPop]);

  if (!verdict) return null;
  const tone = verdict.anyWon ? 'won' : 'lost';
  return (
    <div
      ref={layer}
      className={`verdict-layer${canPop ? '' : ' verdict-layer--plain'}`}
      {...(canPop ? { popover: 'manual' } : {})}
      role="status"
      aria-live="polite"
    >
      <Suspense fallback={null}>
        <Celebration key={verdict.id} kind={verdict.anyWon ? 'win' : 'loss'} points={verdict.total} team={team} seed={verdict.id} />
      </Suspense>
      <motion.button
        type="button"
        className={`verdict verdict--${tone}`}
        onClick={onDismiss}
        aria-label={`${verdict.title}. Tap to dismiss.`}
        initial={motionOff ? false : { opacity: 0, y: 24, scale: 0.96 }}
        animate={motionOff ? { opacity: 1 } : verdict.anyWon ? { opacity: 1, y: 0, scale: 1 } : { opacity: 1, y: 0, scale: 1, x: [0, -7, 7, -4, 4, 0] }}
        transition={{ duration: verdict.anyWon ? 0.3 : 0.45, ease: 'easeOut' }}
      >
        <span className="verdict__title">{verdict.title}</span>
        {verdict.subtitle && <span className="verdict__sub">{verdict.subtitle}</span>}
        <ul className="verdict__rows">
          {verdict.rows.map((r) => (
            <li key={r.key} className={r.won ? 'is-won' : 'is-lost'}>
              <span className="verdict__label">
                {r.label}
                {r.detail?.map((line) => (
                  <span key={line} className="verdict__crowd">{line}</span>
                ))}
                {r.crowd && r.crowd.total > 0 && (
                  <span className="verdict__crowd">{r.crowd.right} of {r.crowd.total} in the room got it right</span>
                )}
              </span>
              <span className="verdict__result">{r.result ?? (r.won ? 'Won' : 'Lost')}</span>
              <span className="verdict__pts">{r.won || r.points > 0 ? `+${r.points}` : '0'}</span>
            </li>
          ))}
        </ul>
        <span className="verdict__total">
          {verdict.totalLabel ?? 'This over'} <strong>{verdict.total > 0 ? `+${verdict.total}` : '0'}</strong> points
        </span>
        {verdict.notes?.map((n) => (
          <span key={n} className="verdict__note">{n}</span>
        ))}
      </motion.button>
    </div>
  );
}
