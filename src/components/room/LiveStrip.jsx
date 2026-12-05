/** A one-line live score shown above other screens, so the match stays in view. */
export function LiveStrip({ sb, status }) {
  if (!sb.started) return null;
  return (
    <p className="live-strip">
      <span className="live-strip__tag">{status.playing ? 'Replay live' : 'Replay paused'}</span>
      <span className="live-strip__score">
        {sb.battingTeam} {sb.runs}/{sb.wickets} ({sb.overs})
      </span>
      {sb.need !== null && !sb.inningsEnded && <span className="live-strip__need">need {sb.need}</span>}
    </p>
  );
}
