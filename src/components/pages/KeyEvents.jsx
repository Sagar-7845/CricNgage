import { shortName } from '../../match/cricsheet.js';
import { Empty } from '../ui/Empty.jsx';
import { IconTimeline } from '../icons.jsx';
import { isWicketKind } from '../../match/cricsheet.js';
import { Player } from '../avatars/PlayerContext.jsx';

const LIMIT = 8;

/** The match so far: wickets and sixes, newest first. Computed from balls already bowled. */
export function keyEvents(events, limit = LIMIT) {
  const out = [];
  for (let i = events.length - 1; i >= 0 && out.length < limit; i--) {
    const e = events[i];
    if (e.type !== 'ball') continue;
    const wicket = e.wickets.find((w) => isWicketKind(w.kind));
    if (wicket) out.push({ key: e.seq, tone: 'wicket', who: wicket.playerOut, over: e.label, text: `${shortName(wicket.playerOut)} out, ${shortName(e.bowler)}` });
    else if (e.runs.batter === 6) out.push({ key: e.seq, tone: 'six', who: e.batter, over: e.label, text: `${shortName(e.batter)} hits a six` });
  }
  return out;
}

/** Match timeline: progress through the replay and the key moments so far. */
export function MatchTimeline({ events, status }) {
  const pct = status.total ? (status.position / status.total) * 100 : 0;
  const items = keyEvents(events);
  return (
    <section className="timeline" aria-labelledby="timeline-h">
      <h2 id="timeline-h" className="group__title">Match timeline</h2>
      <div className="replay__progress" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
      {items.length === 0 ? (
        <Empty icon={IconTimeline}>Wickets and sixes land here.</Empty>
      ) : (
        <ol className="timeline__list">
          {items.map((it) => (
            <li key={it.key} className={`timeline__item timeline__item--${it.tone}`}>
              <span className="timeline__over">{it.over}</span>
              <Player name={it.who} size={28} />
              <span>{it.text}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
