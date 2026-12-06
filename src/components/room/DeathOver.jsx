import { callCount } from '../../match/overCall.js';
import { CallSheet } from '../call/CallSheet.jsx';
import { CaptainRows } from './CaptainCall.jsx';
import { NextOverRows } from './NextOverCall.jsx';

/**
 * The Death over sheet (overs 16 to 20, for supporters of the bowling team): Captain's Call at
 * the top, Next Over Call with the death-over bands below, one 30-second timer and one
 * "Lock my calls" button. The two parts are still separate calls: each settles and is recorded
 * on its own. `calls` and `captain` are the two engines' states; their windows open together.
 */
export function DeathOverSheet({ calls, captain, probs, onChooseCall, onChooseBowler, onLock, onExpire }) {
  const cw = calls.window;
  const kw = captain.window;
  const open = cw && kw ? cw : null;
  const n = (cw ? callCount(cw.calls) : 0) + (kw?.choice ? 1 : 0);
  return (
    <CallSheet
      window={open}
      title={open ? `Death over: over ${cw.over + 1}` : ''}
      subtitle="Replay is at 1x. Captain's Call, then Next Over Call. Tap again to take a call back."
      onExpire={onExpire}
      onClose={onLock}
      action={{ label: n > 0 ? `Lock my calls (${n})` : 'No calls this over', variant: n > 0 ? 'primary' : 'ghost', onClick: onLock }}
    >
      {open && (
        <div className="death-over">
          <section aria-labelledby="death-cap-h" className="death-over__part">
            <h3 id="death-cap-h" className="death-over__head">Captain&rsquo;s Call: you&rsquo;re the captain. Who bowls?</h3>
            <CaptainRows w={kw} onChoose={onChooseBowler} />
          </section>
          <section aria-labelledby="death-nov-h" className="death-over__part">
            <h3 id="death-nov-h" className="death-over__head">Next Over Call</h3>
            <NextOverRows w={cw} probs={probs} onChoose={onChooseCall} />
          </section>
        </div>
      )}
    </CallSheet>
  );
}
