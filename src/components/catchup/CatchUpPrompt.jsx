import { ResponsiveSheet } from '../ui/ResponsiveSheet.jsx';
import { promptText } from '../../match/catchup.js';

/** "You missed N moments. Catch up in about M seconds?" with Catch up and Skip. */
export function CatchUpPrompt({ prompt, onStart, onSkip }) {
  const n = prompt?.moments.length ?? 0;
  return (
    <ResponsiveSheet open={Boolean(prompt)} onOpenChange={(o) => !o && onSkip()} title="Catch up" description={prompt ? promptText(n) : ''} light className="sheet sheet--catchup">
      <div className="sheet__body catchup-prompt">
        <p className="catchup-prompt__kicker">You joined late</p>
        <h2 className="catchup-prompt__title" aria-hidden="true">{prompt ? promptText(n) : ''}</h2>
        <p className="catchup-prompt__note">A quick story of the big moments, in match order.</p>
        <button type="button" className="btn btn--primary btn--wide" onClick={onStart}>Catch up</button>
        <button type="button" className="btn btn--ghost btn--wide" onClick={onSkip}>Skip</button>
      </div>
    </ResponsiveSheet>
  );
}
