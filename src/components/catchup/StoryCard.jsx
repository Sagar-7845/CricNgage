import { Player } from '../avatars/PlayerContext.jsx';
import { teamFill } from '../avatars/PlayerAvatar.jsx';
import { teamCode } from '../../match/preferences.js';
import { FourScene, MilestoneScene, OverScene, ReviewScene, RoomScene, SixScene, SwingScene, WicketScene } from './scenes.jsx';

const LABEL = { wicket: 'Wicket', six: 'Six', four: 'Four', fifty: 'Fifty', hundred: 'Hundred', over: 'Big over', swing: 'Momentum swing', review: 'Review', room: 'In the room' };

function Scene({ m, motionOff }) {
  const d = m.data;
  switch (m.kind) {
    case 'six': return <SixScene motionOff={motionOff} />;
    case 'four': return <FourScene motionOff={motionOff} />;
    case 'wicket': return <WicketScene motionOff={motionOff} />;
    case 'fifty': case 'hundred': return <MilestoneScene kind={m.kind} motionOff={motionOff} />;
    case 'over': return <OverScene runs={d.runs} motionOff={motionOff} />;
    case 'swing': return <SwingScene chance={d.chance} color={teamFill(d.toward)} motionOff={motionOff} />;
    case 'review': return <ReviewScene final={d.final} outcome={d.outcome} motionOff={motionOff} />;
    default: return <RoomScene sub={d.sub} points={d.points} team={null} motionOff={motionOff} />;
  }
}

/** One story card: where it was, the score then, who was involved, the event animation and the caption. */
export function StoryCard({ moment: m, caption, motionOff }) {
  const d = m.data;
  const team = m.score?.team ?? null;
  const batter = m.kind === 'wicket' || m.kind === 'review' ? d.player : d.player;
  return (
    <article className={`story-card story-card--${m.kind}`} style={{ '--story-team': teamFill(team) }} aria-label={`${LABEL[m.kind]} at ${m.label}`}>
      <header className="story-card__meta">
        <span className="story-card__chip">{LABEL[m.kind]}</span>
        <span className="story-card__ball">{m.innings === 1 ? '1st' : '2nd'} innings · over {m.label}</span>
      </header>
      {m.score && (
        <p className="story-card__score">
          <span className="story-card__team" style={{ background: teamFill(team) }} aria-hidden="true" />
          <strong>{teamCode(team)} {m.score.runs}/{m.score.wickets}</strong>
          <span>({m.score.overs} ov)</span>
          {m.score.need != null && m.score.target ? <span className="story-card__need">need {m.score.need}</span> : null}
        </p>
      )}
      <Scene m={m} motionOff={motionOff} />
      {m.kind !== 'room' && m.kind !== 'swing' && (
        <div className="story-card__players">
          {batter && <figure><Player name={batter} team={team} size={56} /><figcaption>{batter}</figcaption></figure>}
          {d.bowler && <figure><Player name={d.bowler} size={56} /><figcaption>{d.bowler}</figcaption></figure>}
        </div>
      )}
      <p className="story-card__caption">{caption}</p>
    </article>
  );
}
