import { useEffect, useMemo, useRef, useState } from 'react';
import { createModel } from '../../game/ai.js';
import { randomPick } from '../../game/duel.js';
import { shortName } from '../../match/cricsheet.js';
import { ballPhase, commitFor, duelState, otherPlayer, randomSalt, roleIn, takeoverPick } from '../../rooms/roomChallenge.js';
import { contestTitle } from '../room/moments.js';
import { OverStrip } from '../OverStrip.jsx';
import { PickPad } from '../PickPad.jsx';
import { Scoreboard } from '../Scoreboard.jsx';
import { FlapBoard } from '../SplitFlap.jsx';

const PICK_SECONDS = 10;
const REVEAL_PAUSE_MS = 2200;
const AWAY_GRACE_MS = 6000;
const STALL_MS = 20000;

/**
 * The two-player Challenge duel. Each phone shows its own side. A pick is committed as a hash,
 * and revealed only once both have committed, so nobody sees the other's number early. If the
 * other player goes offline, this phone plays the AI's picks for them.
 */
export function RoomDuelScreen({ ch, me, presence, api, model, onSettled, onComplete, onBack }) {
  const ds = useMemo(() => duelState(ch), [ch]);
  const opp = otherPlayer(ch, me);
  const oppName = opp === ch.from ? ch.fromName : ch.toName;
  const role = roleIn(ch, me);
  const k = ds.index;
  const phase = ds.complete ? 'done' : ballPhase(ch, k, me);
  const last = ds.resolved.at(-1) ?? null;
  const taken = Boolean(ch.takeover?.[opp]);
  const iWasReplaced = Boolean(ch.takeover?.[me]);
  const oppOnline = Boolean(presence?.[opp]);
  const mine = useRef({}); // k -> { pick, salt }
  const headingRef = useRef(null);
  const [left, setLeft] = useState(PICK_SECONDS);
  const [pause, setPause] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [picked, setPicked] = useState(null);

  useEffect(() => headingRef.current?.focus(), []);

  // After each ball resolves, show both numbers for a moment before the next ball opens.
  const resolvedCount = ds.resolved.length;
  useEffect(() => {
    if (resolvedCount === 0) return undefined;
    setPause(true);
    setPicked(null);
    const t = setTimeout(() => setPause(false), REVEAL_PAUSE_MS);
    return () => clearTimeout(t);
  }, [resolvedCount]);

  const commit = (pick) => {
    if (mine.current[k] || phase !== 'pick' || pause) return;
    const salt = randomSalt();
    mine.current[k] = { pick, salt };
    setPicked(pick);
    api.commit(ch.id, k, commitFor(pick, salt));
  };

  // Ten seconds to pick; a random number is committed if the time runs out.
  useEffect(() => {
    if (phase !== 'pick' || pause) return undefined;
    setLeft(PICK_SECONDS);
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [phase, pause, k]);
  useEffect(() => {
    if (left <= 0 && phase === 'pick' && !pause) commit(randomPick());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  // Keys 1 to 6 also pick.
  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key >= '1' && e.key <= '6') commit(Number(e.key));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Both committed: reveal mine.
  useEffect(() => {
    if (phase !== 'reveal') return;
    const m = mine.current[k];
    if (m) api.reveal(ch.id, k, { pick: m.pick, salt: m.salt });
  }, [phase, k, ch.id, api]);

  // The other player has gone (or is not coming): the AI plays their side from this phone.
  const [awaySince, setAwaySince] = useState(null);
  useEffect(() => {
    if (oppOnline || ds.complete) return setAwaySince(null);
    const t = setTimeout(() => setAwaySince(Date.now()), AWAY_GRACE_MS);
    return () => clearTimeout(t);
  }, [oppOnline, ds.complete]);
  useEffect(() => {
    if (phase !== 'wait-opponent') return setStalled(false);
    const t = setTimeout(() => setStalled(true), STALL_MS);
    return () => clearTimeout(t);
  }, [phase, k]);
  const takeOver = () => api.takeover(ch.id, opp);
  useEffect(() => {
    if (!awaySince || taken || ds.complete) return;
    takeOver();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awaySince]);
  const aiModel = useRef(model ?? createModel());
  const aiWritten = useRef({});
  useEffect(() => {
    if (!taken || ds.complete || aiWritten.current[k] || ch.picks?.[k]?.reveals?.[opp]) return;
    aiWritten.current[k] = true;
    api.revealFor(ch.id, k, opp, { pick: takeoverPick(ch, opp, aiModel.current), ai: true });
  }, [taken, k, ds.complete, ch, opp, api]);

  // The duel is over: mark the challenge done and let the app settle the claim (idempotent).
  useEffect(() => {
    if (!ds.complete) return;
    if (ch.stage === 'accepted') api.act(ch.id, { type: 'finish' });
    onSettled?.(ds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ds.complete]);

  const youBat = role === 'batter';
  const names = ch.from === me ? { player: 'You', ai: oppName } : { player: oppName, ai: 'You' };
  const innings = ds.match.innings[0];
  const batterName = shortName(ch.moment.batter);
  const bowlerName = shortName(ch.moment.bowler);
  const yourPick = last ? last.picks[me] : null;
  const theirPick = last ? last.picks[opp] : null;
  const showing = last && (pause || phase === 'done');

  let prompt;
  if (phase === 'done') prompt = ds.match.innings[0].out ? 'Out. The over is over.' : 'The over is done.';
  else if (pause) prompt = last.ball.out ? 'Out!' : `${last.ball.runs} run${last.ball.runs === 1 ? '' : 's'}`;
  else if (phase === 'pick') prompt = picked ? `Locked in ${picked}` : `${youBat ? 'Bat' : 'Bowl'}: pick 1 to 6 (${Math.max(left, 0)}s)`;
  else if (phase === 'wait-opponent') prompt = taken ? `The AI is playing for ${oppName}.` : `Locked in. Waiting for ${oppName}.`;
  else prompt = 'Revealing together';

  return (
    <main className="screen duel">
      <header className="duel__head">
        <h1 className="duel__title" ref={headingRef} tabIndex={-1}>
          <span className="tape-tag">{contestTitle(ch.moment)}</span>
          <span className="duel__role">You are {youBat ? batterName : bowlerName} · vs {oppName}</span>
        </h1>
      </header>

      <Scoreboard innings={innings} inningsIndex={0} target={null} overMode names={names} />
      <OverStrip balls={innings.balls} size={innings.maxBalls} />

      <section className={`stage${showing && last.ball.out ? ' stage--out' : ''}`} aria-label="This ball">
        <div className="stage__pick">
          <span className="stage__who">You</span>
          <FlapBoard value={showing ? String(yourPick) : picked ? '•' : '?'} size="xl" label={showing ? `You picked ${yourPick}` : 'Your pick hidden'} />
        </div>
        <div className="stage__middle">
          {phase === 'pick' && !pause && !picked && <span className="countdown" role="timer" aria-label={`${Math.max(left, 0)} seconds`}>{Math.max(left, 0)}</span>}
        </div>
        <div className="stage__pick">
          <span className="stage__who">{oppName}</span>
          <FlapBoard value={showing ? String(theirPick) : phase === 'wait-opponent' || phase === 'reveal' || phase === 'wait-reveal' ? '•' : '?'} size="xl" tone="ai" label={showing ? `${oppName} picked ${theirPick}` : `${oppName}'s pick hidden`} />
        </div>
      </section>

      <div className="duel__info">
        <p className="prompt" role="status">{prompt}</p>
        {iWasReplaced && <p className="innings-break">You were away, so the AI played for you. The duel carried on.</p>}
        {phase === 'wait-opponent' && !taken && stalled && (
          <button type="button" className="btn btn--ghost btn--s" onClick={takeOver}>Let the AI play for {oppName}</button>
        )}
      </div>

      <div className="duel__controls">
        {phase === 'done' && !pause && (
          <button type="button" className="btn btn--primary btn--wide" onClick={() => onComplete(ds)}>See the verdict</button>
        )}
        <PickPad
          verb={youBat ? 'Bat' : 'Bowl'}
          selected={picked}
          disabled={phase !== 'pick' || pause || Boolean(picked)}
          onPick={commit}
        />
        <button type="button" className="btn btn--ghost btn--wide" onClick={onBack}>Leave the duel</button>
      </div>
    </main>
  );
}
