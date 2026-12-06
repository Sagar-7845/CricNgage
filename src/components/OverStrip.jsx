import { BALLS_PER_INNINGS } from '../game/duel.js';

function describe(ball) {
  if (ball.out) return 'wicket';
  return `${ball.runs} run${ball.runs === 1 ? '' : 's'}`;
}

/** Ball-by-ball strip of a six-ball over. */
export function OverStrip({ balls, label = 'This over', compact = false, size = BALLS_PER_INNINGS }) {
  const slots = Array.from({ length: size }, (_, i) => balls[i] ?? null);
  return (
    <div className={`over${compact ? ' over--compact' : ''}`}>
      <span className="over__label">{label}</span>
      <ol className="over__balls">
        {slots.map((ball, i) => {
          if (!ball) {
            return (
              <li key={i} className="over__ball over__ball--empty" aria-label={`Ball ${i + 1}: not bowled`} />
            );
          }
          const kind = ball.out ? 'out' : ball.runs === 6 ? 'six' : 'runs';
          return (
            <li key={i} className={`over__ball over__ball--${kind}`} aria-label={`Ball ${i + 1}: ${describe(ball)}`}>
              {ball.out ? 'W' : ball.runs}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
