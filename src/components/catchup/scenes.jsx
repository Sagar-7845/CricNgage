import { motion } from 'framer-motion';
import { FanAvatar } from '../avatars/FanAvatar.jsx';

// The event animations on a story card. Each is a small SVG built from the moment's data. With
// reduced motion they show their final frame and nothing moves.
const T = (motionOff, o) => (motionOff ? { duration: 0 } : o);

function Ground() {
  return (
    <>
      <rect x="0" y="150" width="300" height="30" fill="var(--c-ground-dark)" />
      <rect x="0" y="150" width="300" height="3" fill="var(--c-ground-stripe)" />
    </>
  );
}

export function SixScene({ motionOff }) {
  const path = 'M40 148 C 90 -10, 200 -10, 262 96';
  return (
    <svg className="scene" viewBox="0 0 300 180" aria-hidden="true">
      <Ground />
      <path d="M232 150 V86 M262 150 V78 M292 150 V84" stroke="var(--c-stand-light)" strokeWidth="2" />
      <path d="M220 86 H300" stroke="var(--c-cream)" strokeWidth="2" strokeDasharray="5 4" opacity="0.7" />
      <motion.path d={path} fill="none" stroke="var(--c-tennis)" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 8" initial={{ pathLength: motionOff ? 1 : 0 }} animate={{ pathLength: 1 }} transition={T(motionOff, { duration: 1.1, ease: 'easeOut' })} />
      <motion.circle r="9" fill="var(--c-tennis)" stroke="var(--c-cream)" strokeWidth="1.5" initial={motionOff ? false : { cx: 40, cy: 148 }} animate={{ cx: motionOff ? 262 : [40, 100, 175, 230, 262, 300], cy: motionOff ? 96 : [148, 40, 30, 62, 96, 140] }} transition={T(motionOff, { duration: 1.4, ease: 'easeOut' })} />
      <motion.text x="150" y="130" textAnchor="middle" className="scene__big" initial={{ opacity: motionOff ? 1 : 0, scale: motionOff ? 1 : 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={T(motionOff, { delay: 1, type: 'spring', stiffness: 260, damping: 14 })}>6</motion.text>
    </svg>
  );
}

export function FourScene({ motionOff }) {
  return (
    <svg className="scene" viewBox="0 0 300 180" aria-hidden="true">
      <Ground />
      <path d="M262 150 V110" stroke="var(--c-cream)" strokeWidth="3" />
      <path d="M40 146 H258" stroke="var(--c-tennis)" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" opacity="0.8" />
      <motion.circle cy="140" r="9" fill="var(--c-tennis)" stroke="var(--c-cream)" strokeWidth="1.5" initial={{ cx: motionOff ? 258 : 40 }} animate={{ cx: 258 }} transition={T(motionOff, { duration: 1, ease: [0.2, 0.7, 0.4, 1] })} />
      <motion.text x="150" y="110" textAnchor="middle" className="scene__big" initial={{ opacity: motionOff ? 1 : 0 }} animate={{ opacity: 1 }} transition={T(motionOff, { delay: 0.7, duration: 0.3 })}>4</motion.text>
    </svg>
  );
}

export function WicketScene({ motionOff }) {
  const stumps = [-1, 0, 1];
  return (
    <svg className="scene" viewBox="0 0 300 180" aria-hidden="true">
      <Ground />
      {stumps.map((i) => (
        <motion.rect key={i} x={146 + i * 14} y="86" width="7" height="64" rx="2" fill="var(--c-cream)" initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }} animate={{ x: motionOff ? i * 40 : [0, 0, i * 48], y: motionOff ? 40 : [0, 0, 36], rotate: motionOff ? i * 70 : [0, 0, i * 80], opacity: motionOff ? 0.55 : [1, 1, 0.6] }} transition={T(motionOff, { duration: 1.3, times: [0, 0.35, 1], ease: 'easeOut' })} style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
      ))}
      {[0, 1].map((i) => (
        <motion.rect key={`b${i}`} x={149 + i * 14} y="82" width="12" height="3" rx="1.500" fill="var(--c-tennis)" initial={{ y: 0, rotate: 0 }} animate={{ y: motionOff ? -26 : [0, 0, -34], rotate: motionOff ? 40 : [0, 0, i ? 160 : -160] }} transition={T(motionOff, { duration: 1.3, times: [0, 0.35, 1] })} style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
      ))}
      <motion.circle cy="140" r="8" fill="var(--c-tennis)" stroke="var(--c-cream)" strokeWidth="1.500" initial={{ cx: motionOff ? 156 : 20 }} animate={{ cx: motionOff ? 156 : [20, 150, 150] }} transition={T(motionOff, { duration: 1.3, times: [0, 0.35, 1] })} />
    </svg>
  );
}

export function MilestoneScene({ kind, motionOff }) {
  const number = kind === 'hundred' ? '100' : '50';
  return (
    <svg className="scene" viewBox="0 0 300 180" aria-hidden="true">
      <motion.circle cx="150" cy="86" r="62" fill="none" stroke="var(--c-accent-text)" strokeWidth="5" initial={{ pathLength: motionOff ? 1 : 0 }} animate={{ pathLength: 1 }} transition={T(motionOff, { duration: 1.1, ease: 'easeOut' })} style={{ rotate: -90, transformOrigin: '150px 86px' }} />
      <motion.text x="150" y="108" textAnchor="middle" className="scene__big scene__big--xl" initial={{ opacity: motionOff ? 1 : 0, scale: motionOff ? 1 : 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={T(motionOff, { delay: 0.3, type: 'spring', stiffness: 220, damping: 14 })}>{number}</motion.text>
      <motion.g initial={{ rotate: motionOff ? -30 : 20 }} animate={{ rotate: -30 }} transition={T(motionOff, { delay: 0.5, type: 'spring', stiffness: 120, damping: 10 })} style={{ transformOrigin: '236px 150px' }}>
        <path d="M236 150 L262 96" stroke="var(--c-cream)" strokeWidth="9" strokeLinecap="round" />
      </motion.g>
    </svg>
  );
}

export function OverScene({ runs, motionOff }) {
  const shown = Math.min(runs ?? 0, 36);
  return (
    <svg className="scene" viewBox="0 0 300 180" aria-hidden="true">
      <text x="150" y="102" textAnchor="middle" className="scene__big scene__big--xl">{runs}</text>
      <text x="150" y="132" textAnchor="middle" className="scene__label">runs off the over</text>
      <rect x="30" y="148" width="240" height="10" rx="5" fill="var(--c-surface-raised)" />
      <motion.rect x="30" y="148" height="10" rx="5" fill="var(--c-accent)" initial={{ width: motionOff ? (shown / 36) * 240 : 0 }} animate={{ width: (shown / 36) * 240 }} transition={T(motionOff, { duration: 1, ease: 'easeOut' })} />
    </svg>
  );
}

export function SwingScene({ chance, color, motionOff }) {
  return (
    <svg className="scene" viewBox="0 0 300 180" aria-hidden="true">
      <text x="150" y="96" textAnchor="middle" className="scene__big scene__big--xl">{chance}%</text>
      <text x="150" y="124" textAnchor="middle" className="scene__label">win chance</text>
      <rect x="30" y="144" width="240" height="12" rx="6" fill="var(--c-surface-raised)" />
      <motion.rect x="30" y="144" height="12" rx="6" fill={color} initial={{ width: motionOff ? (chance / 100) * 240 : 120 }} animate={{ width: (chance / 100) * 240 }} transition={T(motionOff, { duration: 1.1, type: 'spring', stiffness: 70, damping: 14 })} />
      <rect x="149" y="138" width="2" height="24" fill="var(--c-cream)" opacity="0.7" />
    </svg>
  );
}

export function ReviewScene({ final, outcome, motionOff }) {
  const text = final === 'out' ? 'OUT' : 'NOT OUT';
  return (
    <svg className="scene" viewBox="0 0 300 180" aria-hidden="true">
      {[56, 90, 124].map((y, i) => (
        <motion.line key={y} x1="30" x2="270" y1={y} y2={y} stroke="var(--c-action-text)" strokeWidth="2" initial={{ opacity: motionOff ? 0.4 : 0, x1: 150, x2: 150 }} animate={{ opacity: 0.4, x1: 30, x2: 270 }} transition={T(motionOff, { delay: i * 0.12, duration: 0.5 })} />
      ))}
      <motion.text x="150" y="104" textAnchor="middle" className="scene__big" initial={{ opacity: motionOff ? 1 : 0, scale: motionOff ? 1 : 1.6 }} animate={{ opacity: 1, scale: 1 }} transition={T(motionOff, { delay: 0.7, type: 'spring', stiffness: 300, damping: 16 })}>{text}</motion.text>
      <text x="150" y="150" textAnchor="middle" className="scene__label">{outcome === 'overturned' ? 'on-field call overturned' : 'on-field call stands'}</text>
    </svg>
  );
}

export function RoomScene({ sub, points, team, motionOff }) {
  return (
    <div className="scene scene--room" aria-hidden="true">
      <FanAvatar team={team} name="Fan" size={92} mood={motionOff ? 'idle' : 'jump'} motionOff={motionOff} />
      <p className="scene__big scene__big--room">{sub === 'lead' ? 'New leader' : sub === 'challenge' ? 'Challenge won' : `+${points}`}</p>
    </div>
  );
}
