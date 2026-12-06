import { MomentCard } from '../room/MatchRoom.jsx';
import { Empty } from '../ui/Empty.jsx';
import { IconPlay } from '../icons.jsx';
import { InfoTip } from '../InfoTip.jsx';

/** Play: the contests on offer (Play the over, with Challenge inside it) and the Friendly duel. */
export function PlayPage({ moments, team, events, onMoment, onDismiss, onSolo }) {
  const first = moments[0] ?? null;
  return (
    <div className="page page--play">
      <section className="group" aria-labelledby="po-h">
        <h2 id="po-h" className="group__title">
          Play the over
          <InfoTip text="Duel the AI over the real over's remaining balls. You play the side your team is on. In a room you can add a Challenge: a claim another fan can accept." />
        </h2>
        <ul className="bullets">
          <li>Duel the AI on a real over</li>
          <li>Add a Challenge for more points</li>
        </ul>
        {first ? (
          moments.map((m, i) => (
            <MomentCard key={m.id} moment={m} primary={i === 0} team={team} events={events} onAct={onMoment} onDismiss={onDismiss} />
          ))
        ) : (
          <Empty icon={IconPlay}>No duels yet. They open as the match heats up.</Empty>
        )}
      </section>

      <section className="group" aria-labelledby="fd-h">
        <h2 id="fd-h" className="group__title">
          Friendly duel
          <InfoTip text="Two innings of six balls each against the AI, which learns your picks. Available any time." />
        </h2>
        <p className="muted">Hand cricket against the AI, any time.</p>
        <button type="button" className={`btn ${first ? 'btn--ghost' : 'btn--primary'}`} onClick={onSolo}>Play a friendly duel</button>
      </section>
    </div>
  );
}
