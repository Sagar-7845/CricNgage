import { Suspense, lazy, useEffect, useState } from 'react';

const Celebration = lazy(() => import('./Celebration.jsx').then((m) => ({ default: m.Celebration })));

/** A one-shot celebration (or loss) over a result screen. It clears itself after 1.6 seconds. */
export function Burst({ kind, points = 0, team, seed }) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOn(false), 1600);
    return () => clearTimeout(t);
  }, []);
  if (!on) return null;
  return (
    <div className="burst-layer" aria-hidden="true">
      <Suspense fallback={null}>
        <Celebration kind={kind} points={points} team={team} seed={seed} />
      </Suspense>
    </div>
  );
}
