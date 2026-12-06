import { optionsFor } from '../../match/milestones.js';
import { CallChip } from '../call/CallChip.jsx';
import { CallSheet } from '../call/CallSheet.jsx';

/** One yes or no question with its chance and the points each side pays. */
function MilestoneRow({ call, choice, onChoose }) {
  return (
    <fieldset className="call-row">
      <legend>{call.text}</legend>
      <div className="call-row__options">
        {optionsFor(call).map((o) => (
          <button key={o.id} type="button" className="call-opt" aria-pressed={choice === o.id} onClick={() => onChoose(call.id, o.id)}>
            <span className="call-opt__label">{o.label}</span>
            <span className="call-opt__odds">
              {Math.round(o.chance * 100)}% · +{o.points}
            </span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** The bottom sheet that opens before overs 7, 10 and 13 with 2 or 3 yes or no calls. */
export function MilestoneCallSheet({ milestones, onChoose, onLock, onExpire }) {
  const w = milestones.window;
  const n = w ? Object.keys(w.choices).length : 0;
  return (
    <CallSheet
      window={w}
      title={w ? `Milestone Call, overs ${w.completed + 1} to ${w.completed + 3}` : ''}
      subtitle="Replay is at 1x. Each call settles when it is decided. Tap again to take a call back."
      onExpire={onExpire}
      onClose={onLock}
      action={{ label: n > 0 ? `Lock my calls (${n})` : 'No calls this time', variant: n > 0 ? 'primary' : 'ghost', onClick: onLock }}
    >
      {w && (
        <div className="call-rows">
          {w.calls.map((c) => (
            <MilestoneRow key={c.id} call={c} choice={w.choices[c.id]} onChoose={onChoose} />
          ))}
        </div>
      )}
    </CallSheet>
  );
}

/** Milestone calls still to be decided, as a chip on the scoreboard. */
export function LiveMilestonesChip({ milestones }) {
  const items = milestones.live.map((c) => ({ key: c.id, title: c.text, label: c.choice === 'yes' ? 'Yes' : 'No', points: c.points }));
  return <CallChip items={items} label="Milestone calls live" />;
}

/** Settled Milestone calls and the session total, for the Calls section. */
export function MilestoneLog({ milestones }) {
  return (
    <details className="calls-log">
      <summary>
        <span>Milestone Calls</span>
        <span className="calls-log__total">
          Session points <strong>{milestones.total}</strong>
        </span>
      </summary>
      {milestones.history.length === 0 && milestones.live.length === 0 ? (
        <p className="game-area__empty">
          In the middle overs, a window opens before overs 7, 10 and 13 with a few yes or no calls: a batter reaching 50, a partnership reaching 50, a team total. A right call earns 10 divided by its chance. Points only.
        </p>
      ) : (
        <ul className="calls-log__list">
          {milestones.live.map((c) => (
            <li key={c.id}>
              <p className="calls-log__head">
                <span>{c.text}</span>
                <strong>{c.choice === 'yes' ? 'Yes' : 'No'}</strong>
              </p>
              <p className="rules__note">Waiting to be decided. Worth +{c.points}.</p>
            </li>
          ))}
          {milestones.history.map((h) => (
            <li key={h.id}>
              <p className="calls-log__head">
                <span>{h.subtitle}</span>
                <strong>{h.total > 0 ? `+${h.total}` : '0'}</strong>
              </p>
              <ul>
                {h.rows.map((r) => (
                  <li key={r.key} className={r.won ? 'is-right' : 'is-wrong'}>{r.label}: {r.won ? 'right' : 'wrong'}.</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
