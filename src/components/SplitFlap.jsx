import { useState } from 'react';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion.js';

/**
 * One split-flap character. When `char` changes, the top leaf (old value) folds down
 * and the bottom leaf (new value) drops into place. Instant under reduced motion.
 */
export function SplitFlap({ char, tone }) {
  const reduced = usePrefersReducedMotion();
  const [current, setCurrent] = useState(char);
  const [previous, setPrevious] = useState(char);
  const [flip, setFlip] = useState(0); // increments per flip; 0 means settled

  if (char !== current) {
    setPrevious(current);
    setCurrent(char);
    setFlip(reduced ? 0 : (n) => n + 1);
  }

  const flipping = flip > 0;
  return (
    <span className={`flap${tone ? ` flap--${tone}` : ''}`} aria-hidden="true">
      <span className="flap__half flap__top">
        <span>{current}</span>
      </span>
      <span className="flap__half flap__bottom">
        <span>{flipping ? previous : current}</span>
      </span>
      {flipping && (
        <>
          <span key={`t${flip}`} className="flap__half flap__top flap__leaf-top">
            <span>{previous}</span>
          </span>
          <span
            key={`b${flip}`}
            className="flap__half flap__bottom flap__leaf-bottom"
            onAnimationEnd={() => setFlip(0)}
          >
            <span>{current}</span>
          </span>
        </>
      )}
    </span>
  );
}

/**
 * A row of split-flap characters, e.g. a score. `label` is what screen readers hear.
 * `pad` left-pads with spaces so the board width stays stable.
 */
export function FlapBoard({ value, pad = 0, label, tone, size = 'm' }) {
  const text = String(value).toUpperCase().padStart(pad, ' ');
  return (
    <span className={`flapboard flapboard--${size}`} role="img" aria-label={label ?? String(value)}>
      {[...text].map((ch, i) => (
        <SplitFlap key={i} char={ch} tone={tone} />
      ))}
    </span>
  );
}
