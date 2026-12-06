import { useState } from 'react';
import { maxClaim } from '../../match/challenge.js';
import { shortName } from '../../match/cricsheet.js';
import { duelState, roleIn } from '../../rooms/roomChallenge.js';
import { Sheet } from '../Sheet.jsx';
import { ClaimCard, claimText } from '../room/PlayOverSetup.jsx';
import { Stepper } from '../room/Stepper.jsx';

/** Which challenge needs this player's attention right now, and what it needs. */
export function pendingChallenge(challenges, me, dismissed, playingId) {
  const list = Object.values(challenges ?? {}).filter((c) => c && (c.from === me || c.to === me));
  for (const c of list) {
    if (dismissed.includes(`${c.id}:${c.stage}`)) continue;
    if (c.to === me && c.stage === 'proposed') return { ch: c, view: 'answer' };
    if (c.from === me && c.stage === 'countered') return { ch: c, view: 'counter' };
    if (c.stage === 'accepted' && c.id !== playingId && !duelState(c).complete) return { ch: c, view: 'play' };
    if (c.from === me && (c.stage === 'declined' || c.stage === 'cancelled')) return { ch: c, view: 'ended' };
  }
  return null;
}

/**
 * The challenge sheet, over any screen: answer an offer (accept, one counter, decline), answer a
 * counter, start an accepted duel, or hear that it was declined. Reuses the app's Sheet.
 */
export function ChallengeSheet({ pending, hist, me, onAct, onPlay, onDismiss }) {
  const ch = pending?.ch;
  const [counterN, setCounterN] = useState(null);
  if (!ch) return <Sheet open={false} title="Challenge" onClose={onDismiss} />;
  const batter = shortName(ch.moment.batter);
  const bowler = shortName(ch.moment.bowler);
  const mine = roleIn(ch, me);
  const other = me === ch.from ? ch.toName : ch.fromName;
  const n = counterN ?? ch.n;
  const claim = (v, title) => <ClaimCard hist={hist} kind={ch.kind} n={v} balls={ch.balls} batter={batter} title={title} />;

  return (
    <Sheet open title="Challenge" onClose={onDismiss}>
      {pending.view === 'answer' && (
        <>
          <p className="claim__quote">
            {ch.fromName} challenges you: {bowler} vs {batter}. You {mine === 'bowler' ? 'bowl' : 'bat'}.
          </p>
          {claim(ch.n, 'The offer')}
          <button type="button" className="btn btn--primary btn--wide" onClick={() => onAct(ch.id, { type: 'accept' })}>Accept</button>
          <p className="rules__note">Or make one counter-offer:</p>
          <Stepper value={n} max={maxClaim(ch.balls)} label="counter" onChange={setCounterN} />
          {claim(n)}
          <button
            type="button"
            className="btn btn--ghost btn--wide"
            disabled={n === ch.n}
            onClick={() => {
              onAct(ch.id, { type: 'counter', n });
              setCounterN(null);
            }}
          >
            Counter with {n}
          </button>
          <button type="button" className="btn btn--ghost btn--wide" onClick={() => onAct(ch.id, { type: 'decline' })}>Decline</button>
        </>
      )}
      {pending.view === 'counter' && (
        <>
          <p className="claim__quote">{ch.toName} counters: {ch.counter} instead of {ch.n}.</p>
          {claim(ch.counter, 'Counter-offer')}
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={() => onAct(ch.id, { type: 'accept' })}>Accept</button>
            <button type="button" className="btn btn--ghost" onClick={() => onAct(ch.id, { type: 'decline' })}>Decline</button>
          </div>
        </>
      )}
      {pending.view === 'play' && (
        <>
          <p className="claim__quote">Agreed with {other}.</p>
          {claim(ch.final, 'The claim')}
          <p className="rules__note">
            {claimText(ch.kind, ch.final, batter)} You {mine === 'bowler' ? `bowl as ${bowler}` : `bat as ${batter}`}. Picks stay secret until both are in.
          </p>
          <button type="button" className="btn btn--primary btn--wide" onClick={() => onPlay(ch)}>Play the over</button>
        </>
      )}
      {pending.view === 'ended' && (
        <p className="claim__quote">{ch.stage === 'declined' ? `${ch.toName} declined.` : 'Challenge cancelled.'} You can still play the over.</p>
      )}
    </Sheet>
  );
}
