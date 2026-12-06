import { useEffect, useRef, useState } from 'react';
import { animate } from 'framer-motion';
import { useFx } from '../../fx/fx.js';

/** A number that counts up (or down) to its new value; it just shows the value when motion is off. */
export function CountUp({ to }) {
  const { motionOff } = useFx();
  const [n, setN] = useState(to);
  const from = useRef(to);
  useEffect(() => {
    if (motionOff || from.current === to) {
      from.current = to;
      setN(to);
      return undefined;
    }
    const c = animate(from.current, to, { duration: 0.7, ease: 'easeOut', onUpdate: (v) => setN(Math.round(v)), onComplete: () => { from.current = to; } });
    return () => {
      c.stop();
      from.current = to;
    };
  }, [to, motionOff]);
  return <span className="count-up">{n}</span>;
}
