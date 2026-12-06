import { CallSheet } from '../call/CallSheet.jsx';
import { Player } from '../avatars/PlayerContext.jsx';

/** The bowler choices: overs left and figures so far. Shared by the Captain's Call sheet and the Death over sheet. */
export function CaptainRows({ w, onChoose }) {
  return (
    <>
      <ul className="cap-list">
        {w.options.map((o) => (
          <li key={o.name}>
            <button type="button" className="cap-opt" aria-pressed={w.choice === o.name} onClick={() => onChoose(o.name)}>
              <Player name={o.name} size={32} />
              <span className="cap-opt__name">{o.short}</span>
              <span className="cap-opt__left">{o.oversLeft} over{o.oversLeft === 1 ? '' : 's'} left</span>
              <span className="cap-opt__fig">{o.figures.overs}-{o.figures.runs}-{o.figures.wickets}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="rules__note">Figures are overs, runs, wickets so far. Points only.</p>
    </>
  );
}

/**
 * Captain's Call: "You're the captain. Who bowls the next over?" Lists the side's bowlers who can
 * still bowl (4 overs at most, not the last over's bowler) with overs left and figures so far.
 */
export function CaptainCallSheet({ captain, onChoose, onLock, onExpire }) {
  const w = captain.window;
  return (
    <CallSheet
      window={w}
      title="You're the captain"
      subtitle={w ? `Who bowls over ${w.completed + 1}? Judged by a model trained on past IPL matches, not by luck. Tap again to clear.` : ''}
      onExpire={onExpire}
      onClose={onLock}
      action={{ label: w?.choice ? 'Lock my choice' : 'No choice this time', variant: w?.choice ? 'primary' : 'ghost', onClick: onLock }}
    >
      {w && <CaptainRows w={w} onChoose={onChoose} />}
    </CallSheet>
  );
}
