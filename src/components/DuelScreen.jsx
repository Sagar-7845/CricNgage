import { useEffect, useReducer, useRef, useState } from 'react';
import { currentInnings, getTarget } from '../game/duel.js';
import { weightsFrom } from '../game/ai.js';
import { createDuel, duelReducer, startBallAction } from '../game/flow.js';
import { AiReadChip } from './AiReadChip.jsx';
import { BrainPanel } from './BrainPanel.jsx';
import { OverStrip } from './OverStrip.jsx';
import { PickPad } from './PickPad.jsx';
import { Scoreboard } from './Scoreboard.jsx';
import { Sheet } from './Sheet.jsx';
import { FlapBoard } from './SplitFlap.jsx';

function outcomeOf(ball) {
  if (!ball) return null;
  if (ball.out) return { text: 'Out', tone: 'out' };
  if (ball.runs === 6) return { text: 'Six', tone: 'six' };
  if (ball.runs === 4) return { text: 'Four', tone: 'runs' };
  return { text: `${ball.runs} run${ball.runs === 1 ? '' : 's'}`, tone: 'runs' };
}

function announce(ball, match) {
  if (!ball) return '';
  const who = ball.batter === 'player' ? 'You' : 'The AI';
  const result = ball.out ? `${who} ${ball.batter === 'player' ? 'are' : 'is'} out.` : `${ball.runs} to ${who === 'You' ? 'you' : 'the AI'}.`;
  const timeout = ball.timedOut ? 'Time ran out, a random number was picked for you. ' : '';
  let tail = '';
  if (match.status === 'complete') tail = ' Match over.';
  else if (ball.inningsEnded) tail = ` Innings over. Target ${getTarget(match)}.`;
  return `${timeout}You ${ball.playerPick}, AI ${ball.aiPick}. ${result}${tail}`;
}

/** The six-ball duel: scoreboard, countdown, split-flap reveal and the over strip. */
/**
 * `framing` (optional) turns the duel into a real contest:
 * { title: 'Bumrah vs Samson', youName, aiName }
 * `format` 'over' with `balls` plays a single real-over innings (see match/over.js).
 */
export function DuelScreen({ firstBatter, model, onModelChange, onComplete, framing = null, format = 'duel', balls }) {
  const [state, dispatch] = useReducer(duelReducer, { firstBatter, model, format, balls }, createDuel);
  const overMode = state.match.format === 'over';
  const { match, phase, count, playerPick, lastBall } = state;
  const actionRef = useRef(null);
  const headingRef = useRef(null);
  const [brainOpen, setBrainOpen] = useState(false);

  // Hand every update of the AI's memory up so it is saved after each ball.
  useEffect(() => {
    onModelChange?.(state.model);
  }, [state.model, onModelChange]);

  // Countdown: one tick a second. The reducer resolves the ball on the last tick.
  useEffect(() => {
    if (phase !== 'countdown') return undefined;
    const t = setTimeout(() => dispatch({ type: 'tick' }), 1000);
    return () => clearTimeout(t);
  }, [phase, count]);

  // Keys 1 to 6 pick a number during the countdown.
  useEffect(() => {
    function onKey(e) {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key >= '1' && e.key <= '6') {
        dispatch({ type: 'pick', pick: Number(e.key) });
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Move focus to the next action whenever one appears, so Enter or Space continues.
  useEffect(() => {
    if (phase === 'reveal') actionRef.current?.focus();
  }, [phase, lastBall]);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const showingLast = phase === 'reveal' && lastBall;
  const viewIndex = showingLast ? lastBall.inningsIndex : match.current;
  const viewInnings = match.innings[viewIndex];
  const viewTarget = viewIndex === 1 ? match.innings[0].runs + 1 : null;

  const liveInnings = currentInnings(match);
  const playerBats = liveInnings.batter === 'player';
  const verb = playerBats ? 'Bat' : 'Bowl';

  const complete = match.status === 'complete';
  const inningsBreak = showingLast && lastBall.inningsEnded && !complete;
  const outcome = showingLast ? outcomeOf(lastBall) : null;

  const youChar = showingLast ? String(lastBall.playerPick) : phase === 'countdown' && playerPick ? '•' : '?';
  const aiChar = showingLast ? String(lastBall.aiPick) : '?';

  function startBall() {
    dispatch(startBallAction(state));
  }

  let actionLabel = phase === 'ready' ? (playerBats ? 'Take guard' : 'Run in to bowl') : 'Next ball';
  if (inningsBreak) actionLabel = playerBats ? 'Start the chase' : `Defend ${match.innings[0].runs}`;
  if (complete) actionLabel = overMode ? 'See the verdict' : 'See the result';

  return (
    <main className="screen duel">
      {showingLast && lastBall.runs === 6 && (
        <div key={`six-${match.current}-${viewInnings.balls.length}`} className="floodlight-burst" aria-hidden="true" />
      )}

      <header className="duel__head">
        <h1 className="duel__title" ref={headingRef} tabIndex={-1}>
          <span className="tape-tag">{framing ? framing.title : 'Friendly duel'}</span>
          <span className="duel__role">
            {framing ? `You are ${framing.youName} · ` : ''}you {playerBats ? 'bat' : 'bowl'}
            {match.current === 1 && !complete && ` · target ${getTarget(match)}`}
          </span>
        </h1>
        <button type="button" className="btn btn--ghost btn--s" aria-haspopup="dialog" onClick={() => setBrainOpen(true)}>
          AI brain
        </button>
      </header>

      <Scoreboard innings={viewInnings} inningsIndex={viewIndex} target={viewTarget} overMode={overMode} />

      <OverStrip balls={viewInnings.balls} size={viewInnings.maxBalls} />

      <section className={`stage${outcome ? ` stage--${outcome.tone}` : ''}`} aria-label="This ball">
        <div className="stage__pick">
          <span className="stage__who">You</span>
          {framing && <span className="stage__name">{framing.youName}</span>}
          <FlapBoard value={youChar} size="xl" label={showingLast ? `You picked ${lastBall.playerPick}` : 'Your pick hidden'} />
        </div>

        <div className="stage__middle">
          {phase === 'countdown' && (
            <span key={count} className="countdown" role="timer" aria-label={`${count} seconds`}>
              {count}
            </span>
          )}
          {outcome && <span className={`outcome outcome--${outcome.tone}`}>{outcome.text}</span>}
          {phase === 'ready' && <span className="stage__vs">vs</span>}
        </div>

        <div className="stage__pick">
          <span className="stage__who">AI</span>
          {framing && <span className="stage__name">{framing.aiName}</span>}
          <FlapBoard value={aiChar} size="xl" tone="ai" label={showingLast ? `AI picked ${lastBall.aiPick}` : 'AI pick hidden'} />
        </div>
      </section>

      <div className="duel__info">
        {showingLast && <AiReadChip ball={lastBall} />}
        {phase === 'countdown' && (
          <p className="prompt">
            {playerPick ? `Locked in ${playerPick}. Change it before zero.` : `${verb}: pick 1 to 6 now`}
          </p>
        )}
        {phase === 'ready' && (
          <p className="prompt prompt--muted">
            {playerBats ? 'Score big, but do not match the AI.' : 'Match the AI to take its wicket.'} Keys 1 to 6 work too.
          </p>
        )}
        {inningsBreak && (
          <p className="innings-break">
            Innings over. {match.innings[0].batter === 'player' ? 'You' : 'The AI'} made {match.innings[0].runs}.{' '}
            {playerBats ? 'You need' : 'The AI needs'} {getTarget(match)} off 6.
          </p>
        )}
      </div>

      <div className="duel__controls">
        {phase !== 'countdown' && (
          <button
            ref={actionRef}
            type="button"
            className="btn btn--primary btn--wide"
            onClick={complete ? () => onComplete({ match, reads: state.reads, model: state.model }) : startBall}
          >
            {actionLabel}
          </button>
        )}
        <PickPad
          verb={verb}
          selected={phase === 'countdown' ? playerPick : showingLast ? lastBall.playerPick : null}
          disabled={phase !== 'countdown'}
          onPick={(n) => dispatch({ type: 'pick', pick: n })}
        />
      </div>

      <Sheet open={brainOpen} title="AI brain" onClose={() => setBrainOpen(false)}>
        <BrainPanel
          brain={lastBall?.brain ?? null}
          pending={phase === 'countdown'}
          currentWeights={weightsFrom(state.model[playerBats ? 'bat' : 'bowl'].scores)}
        />
      </Sheet>

      <p className="sr-only" aria-live="polite">
        {showingLast ? announce(lastBall, match) : ''}
      </p>
    </main>
  );
}
