import { teamCode, teamSlug } from '../../match/preferences.js';

/**
 * The compact score bug pinned to the top on phones and tablets: a broadcast-style strip with the
 * batting team's colour edge, the score, overs, run rate and what is needed.
 */
export function ScoreBug({ sb, status, delayed = false }) {
  if (!sb.started) {
    return (
      <p className="bug bug--idle" role="status">
        <span className="live-pill live-pill--paused">Soon</span>
        <span>Match starts when the replay plays</span>
      </p>
    );
  }
  return (
    <p className="bug" data-team={teamSlug(sb.battingTeam)} role="status" aria-label={`${sb.battingTeam} ${sb.runs} for ${sb.wickets}, ${sb.overs} overs`}>
      <span className="bug__edge" aria-hidden="true" />
      <span className={`live-pill${status.playing ? '' : ' live-pill--paused'}`}>{status.playing ? 'Live' : 'Paused'}</span>
      <span className="bug__team">{teamCode(sb.battingTeam)}</span>
      <span className="bug__score">{sb.runs}<small>/{sb.wickets}</small></span>
      <span className="bug__overs">{sb.overs}<small> ov</small></span>
      <span className="bug__rr">RR {sb.runRate.toFixed(1)}</span>
      {sb.need !== null && !sb.inningsEnded && <span className="bug__need">Need {sb.need} off {sb.ballsLeft}</span>}
      {delayed && <span className="bug__late">Score may be delayed</span>}
    </p>
  );
}
