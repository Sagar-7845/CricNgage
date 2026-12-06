import { useEffect, useRef } from 'react';
import { shortName } from '../../match/cricsheet.js';
import { realOver } from '../../match/over.js';
import { teamCode, teamSlug } from '../../match/preferences.js';
import { phaseNow } from '../../match/phases.js';
import { overs } from '../../match/stats.js';
import { LiveMilestonesChip, MilestoneLog } from './MilestoneCall.jsx';
import { FlapBoard } from '../SplitFlap.jsx';
import { momentCopy } from './moments.js';
import { CallsLog, LockedCallsChip } from './NextOverCall.jsx';
import { ReplayControls, Ticker } from './ReplayParts.jsx';

function formatDate(iso) {
  if (!iso) return '';
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function LiveBoard({ info, sb, calls, callProbs, milestones }) {
  if (!sb.started) {
    return (
      <section className="live" aria-label="Live scoreboard">
        <p className="live__teams">{info.teams.join(' v ')}</p>
        <p className="live__waiting">Not started. Press Play to start the replay.</p>
      </section>
    );
  }
  const b = sb.batter;
  const nb = sb.nonStriker;
  const bw = sb.bowler;
  return (
    <section className="live" aria-label="Live scoreboard">
      <div className="live__head">
        <span className="live__team" data-team={teamSlug(sb.battingTeam)}>
          <span className="team-dot" aria-hidden="true" />
          {sb.battingTeam}
        </span>
        <span className="live__innings">
          <span className="live__phase" data-phase={phaseNow(sb.legalBalls).id}>{phaseNow(sb.legalBalls).label}</span>
          {sb.innings === 1 ? '1st innings' : 'Chase'}
        </span>
      </div>
      <div className="live__score">
        <FlapBoard value={sb.runs} pad={3} size="l" label={`${sb.runs} runs`} />
        <span className="live__wkts">/{sb.wickets}</span>
        <span className="live__overs">
          {sb.overs}
          <small> / {sb.maxOvers} ov</small>
        </span>
      </div>
      {callProbs && <LockedCallsChip calls={calls} probs={callProbs} />}
      {milestones && <LiveMilestonesChip milestones={milestones} />}
      <dl className="live__rates">
        <div>
          <dt>Run rate</dt>
          <dd>{sb.runRate.toFixed(2)}</dd>
        </div>
        <div>
          <dt>Required</dt>
          <dd>{sb.requiredRate === null ? '–' : sb.requiredRate.toFixed(2)}</dd>
        </div>
        <div>
          <dt>Target</dt>
          <dd>{sb.target ?? '–'}</dd>
        </div>
      </dl>
      {sb.need !== null && !sb.inningsEnded && (
        <p className="live__need">
          {sb.battingTeam} need {sb.need} off {sb.ballsLeft} balls
        </p>
      )}
      {b && (
        <dl className="live__players">
          <div>
            <dt>Batter</dt>
            <dd>
              <strong>{shortName(b.name)}</strong> {b.runs} ({b.balls}){b.out ? ' out' : ''}
              {nb && (
                <span className="live__partner">
                  {' '}· {shortName(nb.name)} {nb.runs} ({nb.balls})
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt>Bowler</dt>
            <dd>
              <strong>{shortName(bw.name)}</strong> {bw.wickets}/{bw.runs} ({overs(bw.legalBalls)})
            </dd>
          </div>
        </dl>
      )}
      {sb.matchOver && <p className="live__result">{sb.result}</p>}
    </section>
  );
}

function MomentCard({ moment, primary, team, events, onAct, onDismiss }) {
  const copy = momentCopy(moment, { team });
  const overDone = moment.type === 'matchup' && realOver(events, moment).finished;
  return (
    <article className={`moment moment--${moment.type}${primary ? ' moment--primary' : ''}`}>
      <p className="moment__kicker">{copy.kicker}</p>
      <h3 className="moment__title">{copy.title}</h3>
      {primary && copy.lines.map((l) => <p key={l} className="moment__line">{l}</p>)}
      {primary && overDone && <p className="moment__note">That over has already been bowled. You can still play it against the real result.</p>}
      <div className="moment__actions">
        <button type="button" className={`btn ${primary ? 'btn--primary' : 'btn--ghost'} btn--s`} onClick={() => onAct(moment)}>
          {copy.action}
        </button>
        <button type="button" className="btn btn--ghost btn--s" onClick={() => onDismiss(moment)}>
          Not now
        </button>
      </div>
    </article>
  );
}

/** Home screen: live scoreboard, replay controls, ticker, moments and the solo duel. */
export function MatchRoom({ feed, info, sb, events, status, team, onChangeTeam, moments, onMoment, onDismiss, onSolo, onOpenSettings, announce, calls, callProbs, roomPanel = null, roomsPanel = null, showCallsLog = true, prematch = null, tossLine = null, starStrip = null, milestones = null, pointsPanel = null, demoBar = null, onHome = null, reviewButton = null, extraLock = false }) {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <main className="screen room">
      <header className="room__head">
        <h1 className="room__title" ref={headingRef} tabIndex={-1}>
          <span className="tape-tag">Match Room</span>
        </h1>
        <span className="room__head-actions">
          {onHome && (
            <button type="button" className="btn btn--ghost btn--s" onClick={onHome}>
              Home
            </button>
          )}
          <button type="button" className="btn btn--ghost btn--s" aria-haspopup="dialog" onClick={onOpenSettings}>
            Settings
          </button>
        </span>
      </header>

      <p className="backing" data-team={teamSlug(team)}>
        <span className="team-dot" aria-hidden="true" />
        <span>You back <strong>{teamCode(team)}</strong></span>
        {onChangeTeam && <button type="button" className="backing__change" onClick={onChangeTeam}>Change</button>}
      </p>

      {demoBar}
      {roomPanel}

      <div className="replay-banner">
        <span className="replay-banner__tag">Replay of a real match</span>
        <span className="replay-banner__meta">
          {info.event}
          {info.matchNumber ? `, match ${info.matchNumber}` : ''} · {formatDate(info.date)}
          {info.venue ? ` · ${info.venue}` : ''}
        </span>
      </div>

      {prematch}
      {!prematch && (
        <>
          <LiveBoard info={info} sb={sb} calls={calls} callProbs={callProbs} milestones={milestones} />
          {tossLine}
          {starStrip}
          <ReplayControls feed={feed} status={status} speedLocked={Boolean(calls?.window || milestones?.window || extraLock)} />
          {reviewButton}
          <Ticker events={events} />
        </>
      )}

      <section className="game-area" aria-labelledby="moments-h">
        <h2 id="moments-h" className="panel__title">Moments</h2>
        {moments.length === 0 ? (
          <p className="game-area__empty">
            Moments appear here when a big bowler-batter contest starts, the game goes quiet, or the innings breaks.
          </p>
        ) : (
          moments.map((m, i) => (
            <MomentCard key={m.id} moment={m} primary={i === 0} team={team} events={events} onAct={onMoment} onDismiss={onDismiss} />
          ))
        )}

        <div className="solo">
          <div>
            <h3 className="solo__title">Friendly duel</h3>
            <p className="solo__text">Two innings of six balls against the AI. Any time.</p>
          </div>
          <button type="button" className="btn btn--ghost btn--s" onClick={onSolo}>
            Play
          </button>
        </div>
      </section>

      {roomsPanel}

      {pointsPanel}
      {callProbs && showCallsLog && <CallsLog calls={calls} />}
      {milestones && showCallsLog && <MilestoneLog milestones={milestones} />}

      <p className="room__credit">
        Ball-by-ball data from <a href="https://cricsheet.org" target="_blank" rel="noreferrer">Cricsheet</a>, ODC-By 1.0.
      </p>

      <p className="sr-only" aria-live="polite">{announce}</p>
    </main>
  );
}
