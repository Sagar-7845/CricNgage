import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { teamCode, teamSlug } from '../../match/preferences.js';
import { swung } from '../../match/momentum.js';
import { useFx } from '../../fx/fx.js';

/**
 * A thin win-chance line across the top of the Match centre, second innings only: the chasing side
 * on the left, the defending side on the right, each in its team colour. It pulses when the chance
 * swings by more than 10 points over an over. The numbers come from the model trained on past IPL matches.
 */
export function MomentumRibbon({ m }) {
  const { motionOff } = useFx();
  const [pulse, setPulse] = useState(0);
  const was = useRef(false);
  const swing = swung(m);
  useEffect(() => {
    if (swing && !was.current) setPulse((n) => n + 1);
    was.current = swing;
  }, [swing]);
  if (!m) return null;
  const chase = Math.round(m.p * 100);
  const up = m.swing >= 0;
  return (
    <section className={`ribbon${swing && !motionOff ? ' is-swinging' : ''}`} aria-label={`Win chance: ${teamCode(m.chasing)} ${chase} percent, ${teamCode(m.defending)} ${100 - chase} percent`}>
      <div className="ribbon__labels">
        <span data-team={teamSlug(m.chasing)}>{teamCode(m.chasing)} <strong>{chase}%</strong></span>
        {swing && <span className="ribbon__swing" key={pulse}>{up ? 'Swing to' : 'Swing away from'} {teamCode(m.chasing)}</span>}
        <span data-team={teamSlug(m.defending)}><strong>{100 - chase}%</strong> {teamCode(m.defending)}</span>
      </div>
      <div className="ribbon__bar" aria-hidden="true">
        <motion.span className="ribbon__side ribbon__side--a" data-team={teamSlug(m.chasing)} animate={{ width: `${chase}%` }} transition={motionOff ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 20 }} />
        <span className="ribbon__side ribbon__side--b" data-team={teamSlug(m.defending)} />
        <span className="ribbon__mid" />
      </div>
      <p className="ribbon__note">Win chance from a model trained on past IPL matches</p>
    </section>
  );
}
