import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useFx } from '../../fx/fx.js';
import { onStamp } from '../../overlays/stamp.js';

/** A short "LOCKED" stamp that lands when calls are locked. It lives outside the sheet, so it outlasts the sheet closing. */
export function LockStamp() {
  const { motionOff } = useFx();
  const [stamp, setStamp] = useState(null);
  useEffect(() => onStamp((text) => setStamp({ text, id: Date.now() })), []);
  useEffect(() => {
    if (!stamp) return undefined;
    const t = setTimeout(() => setStamp(null), 900);
    return () => clearTimeout(t);
  }, [stamp]);
  return (
    <div className="stamp-layer" aria-hidden="true">
      <AnimatePresence>
        {stamp && (
          <motion.span
            key={stamp.id}
            className="stamp"
            initial={motionOff ? { opacity: 1 } : { scale: 2.4, opacity: 0, rotate: -14 }}
            animate={motionOff ? { opacity: 1 } : { scale: 1, opacity: 1, rotate: -8 }}
            exit={{ opacity: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 22 }}
          >
            {stamp.text}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
