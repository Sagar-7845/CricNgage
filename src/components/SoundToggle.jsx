import { useFx } from '../fx/fx.js';
import { unlockAudio } from '../fx/sound.js';
import { IconMute, IconSound } from './icons.jsx';

/** The sound toggle in the header: crowd sound, off by default. Disabled while Reduce effects is on. */
export function SoundToggle() {
  const fx = useFx();
  const on = fx.soundOn;
  const label = fx.reduce || fx.lowData ? `Sound is off while ${fx.reduce ? 'Reduce effects' : 'Low-data mode'} is on` : on ? 'Turn crowd sound off' : 'Turn crowd sound on';
  return (
    <button
      type="button"
      className={`icon-btn sound-toggle${on ? ' is-on' : ''}`}
      aria-pressed={on}
      aria-label={label}
      title={label}
      disabled={fx.reduce || fx.lowData}
      onClick={() => {
        unlockAudio();
        fx.setSound(!fx.sound);
      }}
    >
      {on ? <IconSound /> : <IconMute />}
    </button>
  );
}
