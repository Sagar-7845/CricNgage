import { useId, useState } from 'react';

/**
 * A small "Calls locked" chip that expands to list the calls. Reusable for any locked call.
 *  items  [{ key, title, label, points }]
 */
export function CallChip({ items, label = 'Calls locked' }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  if (items.length === 0) return null;
  return (
    <div className="chip-wrap">
      <button type="button" className="chip" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>
        <span className="chip__dot" aria-hidden="true" />
        {label}
        <span className="chip__n">{items.length}</span>
      </button>
      {open && (
        <ul id={panelId} className="chip__list">
          {items.map((i) => (
            <li key={i.key}>
              <span>{i.title}</span>
              <strong>{i.label}</strong>
              <span className="chip__pts">+{i.points}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
