import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { StadiumScene } from './StadiumScene.jsx';
import { roar } from '../../fx/sound.js';

const DURATION = { six: 1.3, wicket: 1.1 };

/** Three stumps that scatter when a wicket falls. */
function Stumps() {
  const bits = [
    { x: -46, r: -28, delay: 0 },
    { x: 8, r: 14, delay: 0.04 },
    { x: 52, r: 31, delay: 0.08 },
  ];
  return (
    <div className="fx-stumps">
      {bits.map((b, i) => (
        <motion.span
          key={i}
          className="fx-stump"
          initial={{ x: (i - 1) * 14, y: 0, rotate: 0, opacity: 1 }}
          animate={{ x: b.x * 3, y: [-10, -70, 20], rotate: b.r * 5, opacity: [1, 1, 0] }}
          transition={{ duration: 1, delay: b.delay, ease: 'easeOut' }}
        />
      ))}
    </div>
  );
}

/** A ball that arcs across the stadium for a six. */
function BallArc() {
  return (
    <motion.span
      className="fx-ball"
      initial={{ left: '18%', top: '72%', scale: 1.2, opacity: 1 }}
      animate={{ left: ['18%', '48%', '84%'], top: ['72%', '14%', '34%'], scale: [1.2, 0.9, 0.35], opacity: [1, 1, 0] }}
      transition={{ duration: 1.2, ease: 'easeOut' }}
    />
  );
}

/**
 * The stadium behind every page: ground, stands, floodlights and a dark overlay so content stays
 * readable. Big moments animate it: a six flashes the floodlights and arcs a ball, a wicket flashes
 * leather red and scatters stumps, a review dims the stadium during the heartbeat.
 *  effect  { kind: 'six' | 'wicket', key }   lit  towers on (0 to 4)   dim  a review is on
 *  still   Reduce effects or prefers-reduced-motion: a static picture, no effects
 */
export function StadiumBackdrop({ effect, lit, dim, still }) {
  const [shown, setShown] = useState(null);
  useEffect(() => {
    if (!effect || still) return undefined;
    setShown(effect);
    if (effect.kind === 'six') roar(0.7);
    const t = setTimeout(() => setShown((s) => (s?.key === effect.key ? null : s)), (DURATION[effect.kind] ?? 1) * 1000 + 100);
    return () => clearTimeout(t);
  }, [effect, still]);

  return (
    <div className="backdrop" aria-hidden="true">
      <StadiumScene lit={lit} still={still} />
      <span className="backdrop__overlay" />
      {!still && (
        <>
          <motion.span className="backdrop__dim" initial={false} animate={{ opacity: dim ? 0.6 : 0 }} transition={{ duration: 0.4 }} />
          <AnimatePresence>
            {shown?.kind === 'six' && (
              <motion.span key={`six-${shown.key}`} className="backdrop__flash backdrop__flash--six" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.75, 0.15, 0.5, 0] }} transition={{ duration: 0.9 }} exit={{ opacity: 0 }} />
            )}
            {shown?.kind === 'wicket' && (
              <motion.span key={`wk-${shown.key}`} className="backdrop__flash backdrop__flash--wicket" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.6, 0] }} transition={{ duration: 0.7 }} exit={{ opacity: 0 }} />
            )}
          </AnimatePresence>
          {shown?.kind === 'six' && <BallArc key={`ball-${shown.key}`} />}
          {shown?.kind === 'wicket' && <Stumps key={`st-${shown.key}`} />}
        </>
      )}
    </div>
  );
}
