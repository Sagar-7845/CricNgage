import { useEffect, useState } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { StadiumScene } from '../stadium/StadiumScene.jsx';
import { useFx } from '../../fx/fx.js';

const DURATION = 3.6; // seconds

/**
 * The opening drone shot, once per session: the night sky with stars, the stands with a
 * flickering crowd, four floodlight towers, the ground and the pitch, zooming in with parallax
 * depth, then fading into the landing screen. Always skippable. With reduced motion (or "Reduce
 * effects") it is a static picture, shown briefly.
 */
export default function Intro({ onDone }) {
  const { motionOff } = useFx();
  const p = useMotionValue(motionOff ? 1 : 0);
  const [lit, setLit] = useState(motionOff ? 4 : 0);
  const titleOpacity = useTransform(p, [0.55, 0.85], [0, 1]);
  const titleY = useTransform(p, [0.55, 0.85], [24, 0]);

  useEffect(() => {
    if (motionOff) {
      const t = setTimeout(onDone, 1600);
      return () => clearTimeout(t);
    }
    const timers = [1, 2, 3, 4].map((n) => setTimeout(() => setLit(n), 250 + n * 420));
    const controls = animate(p, 1, { duration: DURATION, ease: [0.45, 0, 0.2, 1], onComplete: () => setTimeout(onDone, 350) });
    return () => {
      controls.stop();
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motionOff]);

  return (
    <motion.div className="intro" role="region" aria-label="Opening" initial={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <StadiumScene progress={p} lit={lit} still={motionOff} />
      <span className="intro__vignette" aria-hidden="true" />
      <motion.div className="intro__title" style={motionOff ? undefined : { opacity: titleOpacity, y: titleY }}>
        <span className="intro__kicker">Matchday</span>
        <span className="intro__name">CricNgage</span>
      </motion.div>
      <button type="button" className="btn btn--ghost intro__skip" onClick={onDone}>Skip</button>
    </motion.div>
  );
}
