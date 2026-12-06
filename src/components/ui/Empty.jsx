/** An empty state: a small icon and one short, friendly line instead of blank space. */
export function Empty({ icon: Icon, children, className = '' }) {
  return (
    <p className={`empty ${className}`.trim()}>
      {Icon && <span className="empty__icon" aria-hidden="true"><Icon size={22} /></span>}
      <span>{children}</span>
    </p>
  );
}
