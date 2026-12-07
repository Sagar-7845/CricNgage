import { useState } from 'react';
import { picksSeen } from '../game/ai.js';
import { useFx } from '../fx/fx.js';
import { Sheet } from './Sheet.jsx';
import { Switch } from './ui/Switch.jsx';
import { cheer } from '../fx/sound.js';

/** Settings: currently the AI memory and its reset. */
export function SettingsSheet({ open, onClose, model, onResetMemory }) {
  const [stage, setStage] = useState('idle'); // idle | confirm | done
  const seen = picksSeen(model);
  const fx = useFx();

  function close() {
    setStage('idle');
    onClose();
  }

  return (
    <Sheet open={open} title="Settings" onClose={close}>
      <section className="settings" aria-labelledby="fx-h">
        <h3 id="fx-h" className="brain__h">Effects</h3>
        <ul className="settings__toggles">
          <li>
            <Switch id="fx-sound" checked={fx.sound} onCheckedChange={(v) => { fx.setSound(v); if (v) setTimeout(cheer, 50); }} label="Crowd sound" />
            <span className="muted">Off by default</span>
          </li>
          <li>
            <Switch id="fx-reduce" checked={fx.reduce} onCheckedChange={fx.setReduce} label="Reduce effects" />
            <span className="muted">No backdrop animation, confetti or sound</span>
          </li>
          <li>
            <Switch id="fx-low" checked={fx.lowData} onCheckedChange={fx.setLow} label="Low-data mode" />
            <span className="muted">{fx.lowAuto ? 'On because your connection is slow or saving data. ' : ''}No sound, backdrop, confetti or banners; fewer updates; no AI captions</span>
          </li>
        </ul>
      </section>
      <section className="settings" aria-labelledby="mem-h">
        <h3 id="mem-h" className="brain__h">AI memory</h3>
        <p>
          The AI has studied <strong>{seen.total}</strong> of your picks: {seen.bat} while you batted and{' '}
          {seen.bowl} while you bowled. They are saved on this device so it keeps learning across duels.
        </p>

        {stage === 'idle' && (
          <button type="button" className="btn btn--danger btn--wide" onClick={() => setStage('confirm')}>
            Reset AI memory
          </button>
        )}

        {stage === 'confirm' && (
          <div className="settings__confirm" role="alert">
            <p>This wipes everything it has learned about you. It cannot be undone.</p>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => {
                  onResetMemory();
                  setStage('done');
                }}
              >
                Reset
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setStage('idle')}>
                Keep it
              </button>
            </div>
          </div>
        )}

        {stage === 'done' && (
          <p className="settings__done" role="status">Memory cleared. The AI starts from nothing.</p>
        )}
      </section>
    </Sheet>
  );
}
