import { useCallback, useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { useFx } from '../../fx/fx.js';
import { IconClose, IconPause, IconResume } from '../icons.jsx';
import { teamFill } from '../avatars/PlayerAvatar.jsx';
import { StoryCard } from './StoryCard.jsx';

export const CARD_MS = 4500;
const SWIPE = 60;

/**
 * The catch-up story: one animated card per moment (about 4.5 seconds each), progress bars along the
 * top, then a final "You're caught up" card.
 *  - tap right: next, tap left: back (the two halves are buttons, so they work from a keyboard too)
 *  - swipe up: next, swipe down: close, Escape: close, Left and Right arrows, Space pauses
 *  - a full-screen player on phones, a centred story frame from 768 px
 * The cards advance on their own; the pause button (or Space) stops them. Reduce effects and
 * prefers-reduced-motion keep every card still: the timer and progress still run.
 */
export function StoryPlayer({ story, captionOf, onGo, onClose, onJump }) {
  const { motionOff } = useFx();
  const { moments, index } = story;
  const last = moments.length; // the extra "caught up" card
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const swipe = useRef(null);
  const swiped = useRef(false);

  const go = useCallback((i) => {
    setElapsed(0);
    onGo(i);
  }, [onGo]);
  const next = useCallback(() => (index >= last ? onJump() : go(index + 1)), [index, last, go, onJump]);
  const back = useCallback(() => go(Math.max(0, index - 1)), [go, index]);

  useEffect(() => {
    if (paused || index >= last) return undefined;
    const t = setInterval(() => setElapsed((e) => e + 100), 100);
    return () => clearInterval(t);
  }, [paused, index, last]);
  useEffect(() => {
    if (elapsed >= CARD_MS && index < last) go(index + 1);
  }, [elapsed, index, last, go]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') back();
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, back]);

  const onDown = (e) => {
    swipe.current = { x: e.clientX, y: e.clientY };
    swiped.current = false;
  };
  const onUp = (e) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dy = e.clientY - s.y;
    const dx = e.clientX - s.x;
    if (Math.abs(dy) > SWIPE && Math.abs(dy) > Math.abs(dx)) {
      swiped.current = true;
      if (dy < 0) next();
      else onClose();
    }
  };
  const tap = (fn) => () => {
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    fn();
  };

  const done = index >= last;
  const m = moments[index];
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="story__overlay" />
        <Dialog.Content className="story" aria-describedby={undefined} onOpenAutoFocus={(e) => { e.preventDefault(); e.currentTarget.focus(); }}>
          <Dialog.Title className="sr-only">Catch up: {done ? 'you are caught up' : `moment ${index + 1} of ${moments.length}`}</Dialog.Title>
          <div className="story__frame" style={{ '--story-team': teamFill(m?.score?.team ?? null) }} onPointerDown={onDown} onPointerUp={onUp}>
            <ol className="story__bars" aria-hidden="true">
              {[...moments, null].map((_, i) => (
                <li key={i} className="story__bar">
                  <span style={{ width: `${done || i < index ? 100 : i === index ? Math.min(100, (elapsed / CARD_MS) * 100) : 0}%` }} />
                </li>
              ))}
            </ol>
            <div className="story__top">
              <p className="story__tag">Replay of a real match</p>
              {!done && (
                <button type="button" className="icon-btn story__btn" onClick={() => setPaused((p) => !p)} aria-pressed={paused} aria-label={paused ? 'Resume story' : 'Pause story'}>
                  {paused ? <IconResume /> : <IconPause />}
                </button>
              )}
              <Dialog.Close className="icon-btn story__btn" aria-label="Close story"><IconClose /></Dialog.Close>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={done ? 'done' : m.id}
                className="story__stage"
                initial={motionOff ? false : { opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={motionOff ? { opacity: 0 } : { opacity: 0, y: -16 }}
                transition={{ duration: motionOff ? 0 : 0.22 }}
                aria-live="polite"
              >
                {done ? (
                  <div className="story-end">
                    <h2 className="story-end__title">You're caught up</h2>
                    <p className="story-end__sub">{moments.length} moment{moments.length === 1 ? '' : 's'} replayed.</p>
                    <button type="button" className="btn btn--primary btn--wide" onClick={onJump}>Jump to live</button>
                  </div>
                ) : (
                  <StoryCard moment={m} caption={captionOf(m)} motionOff={motionOff} />
                )}
              </motion.div>
            </AnimatePresence>

            {!done && (
              <>
                <button type="button" className="story__zone story__zone--back" aria-label="Previous moment" onClick={tap(back)} disabled={index === 0} />
                <button type="button" className="story__zone story__zone--next" aria-label="Next moment" onClick={tap(next)} />
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
