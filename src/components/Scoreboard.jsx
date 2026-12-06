import { ballsLeft } from '../game/duel.js';
import { FlapBoard } from './SplitFlap.jsx';

const DEFAULT_NAMES = { player: 'You', ai: 'AI' };

/** Runs, balls left and target for one innings. */
/** `names` (optional) renames the two sides, e.g. { player: 'You', ai: 'Bo' } in a room duel. */
export function Scoreboard({ innings, inningsIndex, target, overMode = false, names = DEFAULT_NAMES }) {
  const sideName = (side) => names[side];
  const verb = (side) => (names[side] === 'You' ? '' : 's');
  const left = ballsLeft(innings);
  const need = target !== null ? Math.max(target - innings.runs, 0) : null;

  return (
    <section className="board" aria-label="Scoreboard">
      <header className="board__head">
        <span className="board__innings">{overMode ? 'Play the over' : inningsIndex === 0 ? '1st innings' : 'The chase'}</span>
        <span className="board__batting">
          {sideName(innings.batter)} bat{verb(innings.batter)}
        </span>
      </header>
      <div className="board__grid">
        <div className="board__cell board__cell--runs">
          <span className="board__label">Runs</span>
          <span className="board__runs">
            <FlapBoard value={innings.runs} pad={2} size="l" label={`${innings.runs} runs`} />
            <span className={`board__wkts${innings.out ? ' is-out' : ''}`}>/{innings.out ? 1 : 0}</span>
          </span>
        </div>
        <div className="board__cell">
          <span className="board__label">Balls left</span>
          <FlapBoard value={left} size="m" label={`${left} balls left`} />
        </div>
        <div className="board__cell">
          <span className="board__label">{overMode ? 'Benchmark' : 'Target'}</span>
          {overMode ? (
            <span className="board__none">Real over</span>
          ) : target !== null ? (
            <FlapBoard value={target} pad={2} size="m" label={`target ${target}`} />
          ) : (
            <span className="board__none">Set it</span>
          )}
        </div>
      </div>
      {need !== null && (
        <p className="board__need">
          {need === 0
            ? 'Target reached'
            : left === 0 || innings.out
              ? `Fell ${need} short`
              : `${sideName(innings.batter)} need${verb(innings.batter)} ${need} off ${left}`}
        </p>
      )}
    </section>
  );
}
