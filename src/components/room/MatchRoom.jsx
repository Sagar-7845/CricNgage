import { shortName } from '../../match/cricsheet.js';
import { realOver } from '../../match/over.js';
import { teamSlug } from '../../match/preferences.js';
import { phaseNow } from '../../match/phases.js';
import { overs } from '../../match/stats.js';
import { LiveMilestonesChip } from './MilestoneCall.jsx';
import { FlapBoard } from '../SplitFlap.jsx';
import { Player } from '../avatars/PlayerContext.jsx';
import { momentCopy } from './moments.js';
import { LockedCallsChip } from './NextOverCall.jsx';

export function formatDate(iso) {
  if (!iso) return '';
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function LiveBoard({ info, sb, calls, callProbs, milestones }) {
  if (!sb.started) {
    return (
      <section className="live" aria-label="Live scoreboard">
        <p className="live__teams">{info.teams.join(' v ')}</p>
        <p className="live__waiting">Waiting for the first ball.</p>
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
          <span className="live__edge" aria-hidden="true" />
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
        <ul className="live__players" aria-label="At the crease">
          <li>
            <Player name={b.name} team={sb.battingTeam} />
            <span className="live__who">
              <strong>{shortName(b.name)}</strong>
              <span>{b.runs} ({b.balls}){b.out ? ' out' : ''}</span>
            </span>
          </li>
          {nb && (
            <li className="live__partner">
              <Player name={nb.name} team={sb.battingTeam} size={30} />
              <span className="live__who">
                <strong>{shortName(nb.name)}</strong>
                <span>{nb.runs} ({nb.balls})</span>
              </span>
            </li>
          )}
          <li className="live__bowler">
            <Player name={bw.name} team={sb.bowlingTeam ?? info.teams.find((t) => t !== sb.battingTeam)} />
            <span className="live__who">
              <strong>{shortName(bw.name)}</strong>
              <span>{bw.wickets}/{bw.runs} ({overs(bw.legalBalls)})</span>
            </span>
          </li>
        </ul>
      )}
      {sb.matchOver && <p className="live__result">{sb.result}</p>}
    </section>
  );
}

export function MomentCard({ moment, primary, team, events, onAct, onDismiss }) {
  const copy = momentCopy(moment, { team });
  const overDone = moment.type === 'matchup' && realOver(events, moment).finished;
  return (
    <article className={`moment moment--${moment.type}${primary ? ' moment--primary' : ''}`}>
      {moment.type === 'matchup' && (
        <div className="moment__duel" aria-hidden="true">
          <Player name={moment.bowler} team={moment.bowlingTeam} size={44} />
          <span className="moment__vs">vs</span>
          <Player name={moment.batter} team={moment.battingTeam} size={44} />
        </div>
      )}
      <p className="moment__kicker">{copy.kicker}</p>
      <h3 className="moment__title">{copy.title}</h3>
      {primary && copy.lines.map((l) => <p key={l} className="moment__line">{l}</p>)}
      {primary && overDone && <p className="moment__note">This over has started. Play it anyway?</p>}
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
