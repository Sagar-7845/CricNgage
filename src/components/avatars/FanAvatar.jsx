import { motion } from 'framer-motion';
import { useFx } from '../../fx/fx.js';
import { teamFill, teamInk } from './PlayerAvatar.jsx';

/**
 * A simple fan avatar in the team's colour: head, shoulders and a cap. `mood` animates it:
 * 'cheer' raises a bat, 'jump' bounces, 'sad' slumps. Bots and real users share the same figure.
 */
export function FanAvatar({ team, name = 'Fan', size = 32, mood = 'idle', motionOff: off = false }) {
  const motionOff = off || useFx().lowData; // Low-data: still avatars
  const fill = teamFill(team);
  const ink = teamInk(team);
  const animate = motionOff ? undefined : mood === 'jump' ? { y: [0, -10, 0, -6, 0] } : mood === 'sad' ? { y: [0, 3, 3], rotate: [0, -4, -4] } : undefined;
  return (
    <motion.span className="avatar avatar--fan" style={{ width: size, height: size }} role="img" aria-label={`${name}, fan`} animate={animate} transition={{ duration: 0.9 }}>
      <svg viewBox="0 0 48 48" width={size} height={size} focusable="false" aria-hidden="true">
        <circle cx="24" cy="24" r="23" fill="var(--c-surface-raised)" />
        <path d="M6 44c1-9 8-13 18-13s17 4 18 13z" fill={fill} />
        <circle cx="24" cy="21" r="8" fill="var(--c-cream)" />
        <path d="M15 19c0-6 4-9 9-9s9 3 9 9z" fill={fill} stroke={ink} strokeWidth="1" />
        <path d="M24 19h13" stroke={ink} strokeWidth="2.500" strokeLinecap="round" />
        {mood === 'cheer' && (
          <motion.g animate={motionOff ? undefined : { rotate: [-12, 18, -12] }} transition={{ duration: 0.7, repeat: 2 }} style={{ originX: '38px', originY: '36px' }}>
            <path d="M38 36 44 12" stroke="var(--c-cream)" strokeWidth="3.500" strokeLinecap="round" />
          </motion.g>
        )}
      </svg>
    </motion.span>
  );
}
