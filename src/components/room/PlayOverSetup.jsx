import { useEffect, useRef, useState } from 'react';
import { aiResponse, challengeReducer, claimCard, createChallenge, maxClaim } from '../../match/challenge.js';
import { shortName } from '../../match/cricsheet.js';
import { realOver, roleFor } from '../../match/over.js';
import { teamSlug } from '../../match/preferences.js';
import { contestTitle } from './moments.js';
import { InfoTip } from '../InfoTip.jsx';
import { Stepper } from './Stepper.jsx';

/** The claim in words. The opener is "you"; the claim is always about the batter's runs in the over. */
export function claimText(kind, n, batter) {
  return kind === 'target' ? `${batter} scores at least ${n} this over.` : `${batter} scores fewer than ${n} this over.`;
}

export function ClaimCard({ hist, kind, n, balls, batter, title }) {
  const c = claimCard(hist, kind, n, balls);
  const pct = Math.round(c.share * 100);
  return (
    <div className="claim">
      {title && <p className="claim__title">{title}</p>}
      <p className="claim__text">{claimText(kind, n, batter)}</p>
      <p className="claim__odds">
        {pct}% of real overs {kind === 'target' ? `reached ${n} runs` : `stayed below ${n} runs`}
        {balls < 6 ? ` in their last ${balls} ball${balls === 1 ? '' : 's'}` : ''}.
      </p>
      <p className="claim__points">
        Winner earns <strong>{c.points}</strong> points
      </p>
    </div>
  );
}

/** Pre-over negotiation: draft a claim, let the other player accept or counter, then settle terms. */
function ChallengePanel({ ch, setCh, hist, batter, opponent, onCancel, onRoomSend }) {
  const act = (action) => setCh((c) => challengeReducer(c, action));
  const [counterN, setCounterN] = useState(ch.n);
  const max = maxClaim(ch.balls);

  function send() {
    if (ch.responder === 'player') {
      onRoomSend(ch.n); // goes to the other player's phone; their answer arrives as a pop-up
      return;
    }
    act({ type: 'propose' });
    if (ch.responder === 'ai') {
      const r = aiResponse({ hist, kind: ch.kind, n: ch.n, balls: ch.balls });
      act(r.action === 'accept' ? { type: 'accept' } : { type: 'counter', n: r.n });
    } else {
      setCounterN(ch.n);
    }
  }

  const quote =
    ch.kind === 'target' ? `“I’ll score at least ${ch.n} this over.”` : `“You won’t score ${ch.n} or more this over.”`;

  return (
    <section className="panel challenge" aria-labelledby="challenge-h" aria-live="polite">
      <h2 id="challenge-h" className="panel__title">Challenge</h2>

      {ch.stage === 'drafting' && (
        <>
          <p className="rules__note">
            {ch.kind === 'target' ? 'As the batter, claim a target.' : 'As the bowler, set a limit.'} {opponent} can accept or counter once.
          </p>
          <p className="claim__quote">{quote}</p>
          <Stepper value={ch.n} max={max} label={ch.kind === 'target' ? 'target runs' : 'limit runs'} onChange={(n) => act({ type: 'draft', n })} />
          <ClaimCard hist={hist} kind={ch.kind} n={ch.n} balls={ch.balls} batter={batter} />
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={send}>Send challenge</button>
            <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancel</button>
          </div>
        </>
      )}

      {ch.stage === 'proposed' && (
        <>
          <p className="claim__quote">Pass the phone to {opponent}.</p>
          <ClaimCard hist={hist} kind={ch.kind} n={ch.n} balls={ch.balls} batter={batter} title="The offer" />
          <button type="button" className="btn btn--primary btn--wide" onClick={() => act({ type: 'accept' })}>
            Accept
          </button>
          <p className="rules__note">Or make one counter-offer:</p>
          <Stepper value={counterN} max={max} label="counter" onChange={setCounterN} />
          <ClaimCard hist={hist} kind={ch.kind} n={counterN} balls={ch.balls} batter={batter} />
          <button
            type="button"
            className="btn btn--ghost btn--wide"
            disabled={counterN === ch.n}
            onClick={() => act({ type: 'counter', n: counterN })}
          >
            Counter with {counterN}
          </button>
        </>
      )}

      {ch.stage === 'countered' && (
        <>
          <p className="claim__quote">
            {opponent} {ch.responder === 'ai' ? 'counters' : 'counter-offers'}: {ch.counter} instead of {ch.n}.
          </p>
          <ClaimCard hist={hist} kind={ch.kind} n={ch.counter} balls={ch.balls} batter={batter} title="Counter-offer" />
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={() => act({ type: 'accept' })}>Accept</button>
            <button type="button" className="btn btn--ghost" onClick={() => act({ type: 'decline' })}>Decline</button>
          </div>
        </>
      )}

      {ch.stage === 'accepted' && (
        <>
          <p className="claim__quote">
            {ch.responder === 'ai' && ch.final === ch.n ? `${opponent} accepts.` : 'Agreed.'}
          </p>
          <ClaimCard hist={hist} kind={ch.kind} n={ch.final} balls={ch.balls} batter={batter} title="The claim" />
          <p className="rules__note">The claim decides the winner. The real over is shown alongside afterwards.</p>
        </>
      )}

      {ch.stage === 'declined' && (
        <p className="claim__quote">Counter declined. No challenge; just play the over.</p>
      )}
    </section>
  );
}

/** "Play the over": your role follows your team, with an optional Challenge before the first ball. */
export function PlayOverSetup({ moment, team, events, hist, onStart, onBack, roomChallenge = null }) {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const role = roleFor(team, moment);
  const batter = shortName(moment.batter);
  const bowler = shortName(moment.bowler);
  const youName = role === 'batter' ? batter : bowler;
  const balls = moment.ballsRemaining;
  const overDone = realOver(events, moment).finished;

  const [responder, setResponder] = useState('ai');
  const [ch, setCh] = useState(null);
  const negotiating = ch && (ch.stage === 'proposed' || ch.stage === 'countered');
  const eligible = roomChallenge?.eligible ?? [];
  const [targetId, setTargetId] = useState(null);
  const target = eligible.find((p) => p.id === targetId) ?? eligible[0] ?? null;
  const sent = roomChallenge?.sent ?? null;
  const opponent = responder === 'ai' ? 'AI' : responder === 'player' ? target?.nickname ?? 'The other player' : 'Your friend';

  return (
    <main className="screen contest">
      <header className="contest__head">
        <span className="tape-bar" aria-hidden="true" />
        <p className="start__kicker">Play the over</p>
        <h1 className="contest__title" ref={headingRef} tabIndex={-1}>
          {contestTitle(moment)}
        </h1>
      </header>

      <section className="panel" aria-labelledby="role-h" data-team={teamSlug(team)}>
        <h2 id="role-h" className="panel__title">Your role</h2>
        <p className="role-line">
          <span className="team-dot" aria-hidden="true" />
          You back {team}, who are {role === 'bowler' ? 'bowling' : 'batting'}. You {role === 'bowler' ? 'bowl' : 'bat'} as{' '}
          <strong>{youName}</strong>.
        </p>
        <p className="rules__note">
          {balls} ball{balls === 1 ? '' : 's'} against the AI.{' '}
          {role === 'bowler' ? 'Take a wicket or concede fewer runs than the real over.' : 'Score more than the real over, without getting out.'}
          <InfoTip text={`One innings of what is left of the real over. No swap, no chase. ${role === 'bowler' ? `You win by taking a wicket or conceding fewer runs than ${batter} scores off ${bowler} in the real over.` : `You win by scoring more than ${batter} does in the real over, without getting out.`}`} />
        </p>
        <p className="rules__note">
          {overDone ? 'Real over done: verdict straight away.' : 'Real over still on: the verdict waits for it.'}
        </p>
      </section>

      {ch && (
        <ChallengePanel
          ch={ch}
          setCh={setCh}
          hist={hist}
          batter={batter}
          opponent={opponent}
          onCancel={() => setCh(null)}
          onRoomSend={(n) => {
            roomChallenge.send(target, n, moment, role);
            setCh(null);
          }}
        />
      )}

      {!ch && (
        <section className="panel" aria-labelledby="offer-h">
          <h2 id="offer-h" className="panel__title">Challenge your opponent</h2>
          <p className="rules__note">
            Make a claim before the first ball.
            <InfoTip text={`${role === 'batter' ? `Claim ${batter} will score at least N runs this over` : `Say ${batter} will score fewer than N runs this over`}. Your opponent accepts or counters once. If the claim holds you win points: the rarer the claim, the more points.`} />
          </p>
          <fieldset className="opponent">
            <legend>Opponent</legend>
            <label>
              <input type="radio" name="responder" checked={responder === 'ai'} onChange={() => setResponder('ai')} /> The AI (solo)
            </label>
            {!roomChallenge && (
              <label>
                <input type="radio" name="responder" checked={responder === 'friend'} onChange={() => setResponder('friend')} /> A friend (pass the phone)
              </label>
            )}
            {roomChallenge && (
              <label>
                <input
                  type="radio"
                  name="responder"
                  checked={responder === 'player'}
                  disabled={eligible.length === 0}
                  onChange={() => setResponder('player')}
                />{' '}
                A player in this room
              </label>
            )}
          </fieldset>
          {roomChallenge && responder === 'player' && eligible.length > 0 && (
            <div className="join">
              <label className="join__label" htmlFor="target">Challenge</label>
              <select id="target" className="field" value={target?.id ?? ''} onChange={(e) => setTargetId(e.target.value)}>
                {eligible.map((p) => (
                  <option key={p.id} value={p.id}>{p.nickname}</option>
                ))}
              </select>
            </div>
          )}
          {roomChallenge && eligible.length === 0 && (
            <p className="rules__note">No one backing the other team is online in this room yet.</p>
          )}
          {sent && (
            <p className="claim__quote" role="status">
              Challenge sent to {sent.toName}: {claimText(sent.kind, sent.stage === 'countered' ? sent.counter : sent.n, batter)}{' '}
              <button type="button" className="btn btn--ghost btn--s" onClick={() => roomChallenge.cancelSent(sent)}>Cancel</button>
            </p>
          )}
          <button
            type="button"
            className="btn btn--primary btn--wide"
            disabled={responder === 'player' && !target}
            onClick={() => setCh(createChallenge({ role, balls, responder }))}
          >
            Make a challenge
          </button>
        </section>
      )}

      <section className="panel" aria-label="Start">
        <button
          type="button"
          className={`btn btn--wide ${ch?.stage === 'accepted' ? 'btn--primary' : 'btn--ghost'}`}
          disabled={negotiating}
          onClick={() => onStart({ challenge: ch?.stage === 'accepted' ? ch : null })}
        >
          {ch?.stage === 'accepted' ? 'Play the over for the claim' : 'Just play the over'}
        </button>
        <button type="button" className="btn btn--ghost btn--wide" onClick={onBack}>
          Back to match
        </button>
      </section>
    </main>
  );
}
