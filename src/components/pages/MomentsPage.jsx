import { Player } from '../avatars/PlayerContext.jsx';
import { Empty } from '../ui/Empty.jsx';
import { IconFilm } from '../icons.jsx';
import { teamCode } from '../../match/preferences.js';

const LABEL = { wicket: 'Wicket', six: 'Six', four: 'Four', fifty: 'Fifty', hundred: 'Hundred', over: 'Big over', swing: 'Swing', review: 'Review', room: 'Room' };

/** Every moment so far as a card. Tap one to watch the story from there. */
export function MomentsPage({ moments, captionOf, onOpen, onCatchUp }) {
  return (
    <div className="page page--moments">
      <section className="group" aria-labelledby="moments-h">
        <h2 id="moments-h" className="group__title">Moments so far</h2>
        {moments.length === 0 ? (
          <Empty icon={IconFilm}>No big moments yet. Wickets, sixes and fifties land here.</Empty>
        ) : (
          <>
            <button type="button" className="btn btn--primary btn--wide" onClick={() => onOpen(moments[0])}>Watch the story</button>
            <ol className="moment-list">
              {[...moments].reverse().map((m) => (
                <li key={m.id}>
                  <button type="button" className={`moment-card moment-card--${m.kind}`} onClick={() => onOpen(m)}>
                    <span className="moment-card__who" aria-hidden="true">
                      {m.data.player && m.kind !== 'room' ? <Player name={m.data.player} team={m.score?.team} size={40} /> : <IconFilm size={28} />}
                    </span>
                    <span className="moment-card__body">
                      <span className="moment-card__head">
                        <span className="moment-card__chip">{LABEL[m.kind]}</span>
                        <span className="moment-card__ball">over {m.label}{m.score ? ` · ${teamCode(m.score.team)} ${m.score.runs}/${m.score.wickets}` : ''}</span>
                      </span>
                      <span className="moment-card__caption">{captionOf(m)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </div>
  );
}
