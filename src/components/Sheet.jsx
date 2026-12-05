import { useEffect, useId, useRef } from 'react';

/**
 * Modal sheet built on the native <dialog>: focus is trapped while open, Escape closes it,
 * and focus returns to the opener. Clicking the backdrop also closes it.
 */
export function Sheet({ open, title, onClose, children }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet__body">
        <header className="sheet__head">
          <h2 id={titleId} className="sheet__title">{title}</h2>
          <button type="button" className="btn btn--ghost btn--s" onClick={onClose}>
            Close
          </button>
        </header>
        {open && children}
      </div>
    </dialog>
  );
}
