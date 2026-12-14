/** Grey blocks in the shape of what is coming, while it loads. */
export function Skeleton({ rows = 3, label = 'Loading' }) {
  return (
    <div className="skeleton" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => <span key={i} className="skeleton__row" aria-hidden="true" />)}
    </div>
  );
}
