import { useId, useState } from 'react';
import { IconInfo } from './icons.jsx';

/** An info icon with the longer detail behind it: opens on hover, focus or tap; Escape closes it. */
export function InfoTip({ text, label = 'More detail' }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span className={`info${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="info__btn"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      >
        <IconInfo size={16} />
      </button>
      <span id={id} role="tooltip" className="info__tip">{text}</span>
    </span>
  );
}
