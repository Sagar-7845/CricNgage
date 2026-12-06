import { useEffect, useRef, useState } from 'react';
import { picksSeen } from '../game/ai.js';
import { aiTossChoice, firstBatterFrom, toss } from '../game/duel.js';
import { FlapBoard } from './SplitFlap.jsx';

/** Title, rules and the toss. Calls onStart(firstBatter) when the players walk out. */
export function StartScreen({ onStart, model, onOpenSettings, onBack }) {
  const seen = picksSeen(model).total;
  const [tossState, setTossState] = useState(null); // { landed, playerWon, aiChoice? }
  const headingRef = useRef(null);
  const nextRef = useRef(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    if (tossState) nextRef.current?.focus();
  }, [tossState]);

  function call(side) {
    const result = toss(side);
    setTossState(result.playerWon ? result : { ...result, aiChoice: aiTossChoice() });
  }

  return (
    <main className="screen start">
      <header className="start__head">
        <div className="topbar">
          <span className="tape-bar" aria-hidden="true" />
          <div className="topbar__actions">
            {onBack && (
              <button type="button" className="btn btn--ghost btn--s" onClick={onBack}>
                Match Room
              </button>
            )}
            <button type="button" className="btn btn--ghost btn--s" aria-haspopup="dialog" onClick={onOpenSettings}>
              Settings
            </button>
          </div>
        </div>
        <h1 className="start__title" ref={headingRef} tabIndex={-1}>
          Cric<span>Ngage</span>
        </h1>
        <p className="start__kicker">Friendly duel</p>
      </header>

      <section className="panel rules" aria-labelledby="rules-h">
        <h2 id="rules-h" className="panel__title">Six balls. One wicket.</h2>
        <ol className="rules__list">
          <li>You and the AI each show 1 to 6 before the 3-second countdown ends.</li>
          <li>Same number: the batter is out. Different: the batter scores their number.</li>
          <li>Then you swap, and the second batter chases the target.</li>
        </ol>
        <p className="rules__note">
          The AI watches every number you pick and tries to read your next one.
          {seen > 0 && ` It has already studied ${seen} of your picks on this device.`}
        </p>
      </section>

      <section className="panel toss" aria-labelledby="toss-h" aria-live="polite">
        <h2 id="toss-h" className="panel__title">The toss</h2>

        <div className="toss__coin">
          <FlapBoard value={tossState ? tossState.landed : '?????'} pad={5} size="m" label={tossState ? `It landed ${tossState.landed}` : 'Coin not tossed'} />
        </div>

        {!tossState && (
          <>
            <p className="toss__prompt">Call it.</p>
            <div className="btn-row">
              <button type="button" className="btn btn--primary" onClick={() => call('heads')}>Heads</button>
              <button type="button" className="btn btn--primary" onClick={() => call('tails')}>Tails</button>
            </div>
          </>
        )}

        {tossState?.playerWon && (
          <>
            <p className="toss__prompt">You won the toss. What will you do?</p>
            <div className="btn-row">
              <button ref={nextRef} type="button" className="btn btn--primary" onClick={() => onStart(firstBatterFrom('player', 'bat'))}>
                Bat first
              </button>
              <button type="button" className="btn btn--primary" onClick={() => onStart(firstBatterFrom('player', 'bowl'))}>
                Bowl first
              </button>
            </div>
          </>
        )}

        {tossState && !tossState.playerWon && (
          <>
            <p className="toss__prompt">
              The AI won the toss and will {tossState.aiChoice} first.
            </p>
            <button
              ref={nextRef}
              type="button"
              className="btn btn--primary btn--wide"
              onClick={() => onStart(firstBatterFrom('ai', tossState.aiChoice))}
            >
              {tossState.aiChoice === 'bat' ? 'Walk out to bowl' : 'Walk out to bat'}
            </button>
          </>
        )}
      </section>
    </main>
  );
}
