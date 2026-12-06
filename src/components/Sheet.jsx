import { useId } from 'react';
import { ResponsiveSheet } from './ui/ResponsiveSheet.jsx';

/**
 * A modal sheet (a Radix dialog): a bottom sheet on phones you can swipe down, a centred dialog
 * on desktop. Focus is trapped while open, Escape closes it, focus returns to the opener.
 */
export function Sheet({ open, title, onClose, children }) {
  const titleId = useId();
  return (
    <ResponsiveSheet open={open} onOpenChange={(o) => !o && onClose()} title={title} className="sheet">
      <div className="sheet__body">
        <header className="sheet__head">
          <h2 id={titleId} className="sheet__title" aria-hidden="true">{title}</h2>
          <button type="button" className="btn btn--ghost btn--s" onClick={onClose}>
            Close
          </button>
        </header>
        {open && children}
      </div>
    </ResponsiveSheet>
  );
}
