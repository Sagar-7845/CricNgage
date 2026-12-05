import { PICKS } from '../game/duel.js';
import { HandIcon } from './HandIcon.jsx';

/** Six large pick buttons in a 3 x 2 grid. Keys 1 to 6 are handled by the duel screen. */
export function PickPad({ selected, disabled, onPick, verb }) {
  return (
    <div className="pad" role="group" aria-label={`${verb}: choose 1 to 6`}>
      {PICKS.map((n) => (
        <button
          key={n}
          type="button"
          className="pad__btn"
          aria-pressed={selected === n}
          aria-label={`${verb} ${n}`}
          aria-keyshortcuts={String(n)}
          disabled={disabled}
          onClick={() => onPick(n)}
        >
          <HandIcon count={n} />
          <span className="pad__digit">{n}</span>
        </button>
      ))}
    </div>
  );
}
