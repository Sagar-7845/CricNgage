import { teamCode, teamSlug } from '../../match/preferences.js';
import { Empty } from '../ui/Empty.jsx';
import { IconPlay } from '../icons.jsx';
import { LiveBoard, MomentCard, formatDate } from '../room/MatchRoom.jsx';
import { ReplayControls, Ticker } from '../room/ReplayParts.jsx';
import { InfoTip } from '../InfoTip.jsx';

/** The one-line "what is this" strip: a replay, always labelled, with the match details behind an info icon. */
export function ReplayTag({ info }) {
  const detail = `${info.event}${info.matchNumber ? `, match ${info.matchNumber}` : ''} · ${formatDate(info.date)}${info.venue ? ` · ${info.venue}` : ''}`;
  return (
    <p className="replay-banner">
      <span className="replay-banner__tag">Replay of a real match</span>
      <span className="replay-banner__meta">{info.teams.map(teamCode).join(' v ')}</span>
      <InfoTip text={detail} label="Match details" />
    </p>
  );
}

/**
 * Match Centre: the scoreboard (on narrow and mid screens; wide screens keep it in the left
 * column), the replay controls, the ball strip and the current moment.
 */
export function MatchCentre({ feed, info, sb, events, status, team, calls, callProbs, milestones, extraLock, reviewButton, prematch, tossLine, starStrip, showScore, ribbon = null, moments, onMoment, onDismiss, onPlayPage, announce }) {
  const current = moments[0] ?? null;
  return (
    <div className="page page--match">
      {ribbon}
      <ReplayTag info={info} />
      {prematch}
      {!prematch && (
        <>
          {showScore && <LiveBoard info={info} sb={sb} calls={calls} callProbs={callProbs} milestones={milestones} />}
          {showScore && tossLine}
          {showScore && starStrip}
          <ReplayControls feed={feed} status={status} speedLocked={Boolean(calls?.window || milestones?.window || extraLock)} />
          {reviewButton}
          <Ticker events={events} />
        </>
      )}
      <section className="group" aria-labelledby="moment-h">
        <h2 id="moment-h" className="group__title">Current moment</h2>
        {current ? (
          <>
            <MomentCard moment={current} primary team={team} events={events} onAct={onMoment} onDismiss={onDismiss} />
            {moments.length > 1 && (
              <button type="button" className="link-btn" onClick={onPlayPage}>{moments.length - 1} more on Play</button>
            )}
          </>
        ) : (
          <Empty icon={IconPlay}>All quiet. Big moments pop up here.</Empty>
        )}
      </section>
      <p className="sr-only" aria-live="polite">{announce}</p>
    </div>
  );
}

/** Left column on wide screens: scoreboard, phase, toss line, Star Picks strip and the timeline. */
export function ScoreColumn({ info, sb, calls, callProbs, milestones, tossLine, starStrip, children }) {
  return (
    <div className="stack">
      <LiveBoard info={info} sb={sb} calls={calls} callProbs={callProbs} milestones={milestones} />
      {tossLine}
      {starStrip}
      {children}
    </div>
  );
}

export const backingLabel = (team) => (team ? { code: teamCode(team), slug: teamSlug(team) } : null);
