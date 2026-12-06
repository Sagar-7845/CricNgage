import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { animate, motion } from 'framer-motion';
import { FanAvatar } from '../avatars/FanAvatar.jsx';
import { useFx } from '../../fx/fx.js';
import { buzz, cheer, groan, roar } from '../../fx/sound.js';
import { BIG_WIN, confettiCount, lossLine } from './lines.js';

/** The points counting up with a spring. */
export function PointsCount({ to, motionOff }) {
  const [n, setN] = useState(motionOff ? to : 0);
  useEffect(() => {
    if (motionOff) {
      setN(to);
      return undefined;
    }
    const c = animate(0, to, { type: 'spring', stiffness: 90, damping: 14, onUpdate: (v) => setN(Math.round(v)) });
    return () => c.stop();
  }, [to, motionOff]);
  return <span className="celebrate__points">+{n}</span>;
}

export const FX_MS = 1200;

/** Confetti and flashes go to a layer behind the page content (`#fx-behind`), so they never cover text. */
function Behind({ children }) {
  const host = typeof document === 'undefined' ? null : document.getElementById('fx-behind');
  return host ? createPortal(children, host) : children;
}

function Confetti({ count }) {
  const pieces = useMemo(
    () => Array.from({ length: count }, (_, i) => ({
      id: i,
      x: ((i * 37) % 100) + (i % 3) - 1,
      dx: ((i * 53) % 60) - 30,
      rot: ((i * 71) % 720) - 360,
      delay: (i % 8) * 0.025,
      size: 9 + (i % 4) * 3,
    })),
    [count],
  );
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          className="confetti__ball"
          style={{ left: `${p.x}%`, width: p.size, height: p.size }}
          initial={{ y: -20, opacity: 1, rotate: 0 }}
          animate={{ y: ['-2vh', '60vh', '78vh'], x: [0, p.dx, p.dx * 1.4], rotate: p.rot, opacity: [1, 1, 0] }}
          transition={{ duration: 1, delay: p.delay, ease: 'easeIn' }}
        />
      ))}
    </div>
  );
}

function Stumps() {
  return (
    <div className="fx-stumps fx-stumps--card" aria-hidden="true">
      {[-1, 0, 1].map((i) => (
        <motion.span
          key={i}
          className="fx-stump"
          initial={{ x: i * 14, y: 0, rotate: 0, opacity: 1 }}
          animate={{ x: i * 70 + 10, y: [-6, -40, 24], rotate: i * 70 + 25, opacity: [1, 1, 0] }}
          transition={{ duration: 0.9, delay: Math.abs(i) * 0.04, ease: 'easeOut' }}
        />
      ))}
    </div>
  );
}

/**
 * A win or a loss, over the top of a verdict or a result. All of it is short: a win is a floodlight
 * flash, tennis-ball confetti, points counting up with a spring, the fan avatar celebrating and a
 * short vibration (up to 1.5 s; over 50 points the celebration is bigger). A loss is a brief dim,
 * a small shake of the card, scattering stumps and a short line (under 1.5 s).
 *  kind 'win' | 'loss'   points   what was won   team   your team (the fan avatar)   seed   picks the loss line
 */
export function Celebration({ kind, points = 0, team, seed = '' }) {
  const { motionOff, effectsOff } = useFx();
  const big = kind === 'win' && points > BIG_WIN;
  // The confetti, flash, dim and stumps last about 1.2 seconds and are then removed from the page.
  const [fxOn, setFxOn] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setFxOn(false), FX_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (effectsOff) return;
    if (kind === 'win') {
      buzz(big ? [60, 40, 60, 40, 120] : [40, 30, 60]);
      if (big) roar(0.9);
      else cheer();
    } else {
      buzz([30]);
      groan();
    }
  }, [kind, big, effectsOff]);

  if (kind === 'win') {
    return (
      <div className={`celebrate celebrate--win${big ? ' celebrate--big' : ''}`} aria-hidden={motionOff ? undefined : true}>
        {fxOn && !motionOff && !effectsOff && (
          <Behind>
            <motion.span className="celebrate__flash" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.8, 0.1, 0.45, 0] }} transition={{ duration: 0.8 }} />
            <Confetti count={confettiCount(points)} />
          </Behind>
        )}
        <div className="celebrate__badge">
          <FanAvatar team={team} name="You" size={big ? 56 : 44} mood={motionOff || effectsOff ? 'idle' : big ? 'jump' : 'cheer'} motionOff={motionOff || effectsOff} />
          {points > 0 && <PointsCount to={points} motionOff={motionOff || effectsOff} />}
          {big && <span className="celebrate__big">Huge</span>}
        </div>
      </div>
    );
  }
  return (
    <div className="celebrate celebrate--loss">
      {fxOn && !motionOff && !effectsOff && (
        <>
          <Behind>
            <motion.span className="celebrate__dim" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.55, 0] }} transition={{ duration: 1 }} />
          </Behind>
          <Stumps />
        </>
      )}
      <p className="celebrate__line">{lossLine(seed)}</p>
    </div>
  );
}
