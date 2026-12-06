import { useEffect, useRef, useState } from 'react';
import { CHOICES, basePoints, decisionText, outcomeShare, prompt } from '../../match/drs.js';
import { CallSheet } from '../call/CallSheet.jsx';
import { Heartbeat, enableHeartbeatSound } from '../call/Heartbeat.jsx';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The "Simulated review" tag: shown wherever a Demo Tour review appears. */
export function SimulatedTag() {
  return <span className="sim-tag">Simulated review</span>;
}

/**
 * The DRS Call sheet: "Review pending: batter vs bowler", the on-field call, who reviewed, and the
 * two calls. Calls lock 20 seconds after the review starts; the heartbeat speeds up towards it.
 */
export function DrsCallSheet({ drs, data, onChoose, onExpire }) {
  const c = drs.current;
  const open = c && c.phase === 'open' ? { id: c.id, openedAt: c.openedAt, seconds: c.seconds } : null;
  const [sound, setSound] = useState(false);
  const toggleSound = () => {
    if (!sound && !enableHeartbeatSound()) return;
    setSound((s) => !s);
  };
  const p = c ? prompt(c.review) : null;
  const fan = Boolean(c?.review.fan);
  return (
    <CallSheet
      window={open}
      title="DRS Call"
      subtitle="Calls lock 20 seconds after the review starts. Tap again to take a call back."
      onExpire={onExpire}
      dismissible={false}
      action={{ label: c?.choice ? 'Call made. It locks when the timer ends' : 'Make your call before the timer ends', variant: 'ghost', disabled: true }}
    >
      {c && p && (
        <div className="drs">
          <div className="drs__info">
            {c.review.simulated && <SimulatedTag />}
            <h3 className="drs__title">{p.title}</h3>
            <p className="drs__line">{p.onField}</p>
            <p className="drs__line">{p.by}</p>
          </div>
          <div className="drs__beat">
            <Heartbeat openedAt={c.openedAt} seconds={c.seconds} sound={sound} />
            <button type="button" className="btn btn--ghost btn--s" aria-pressed={sound} onClick={toggleSound}>
              Heartbeat sound: {sound ? 'On' : 'Off'}
            </button>
          </div>
          <div className="call-row__options drs__options">
            {CHOICES.map((o) => (
              <button key={o.id} type="button" className="call-opt" aria-pressed={c.choice === o.id} onClick={() => onChoose(o.id)}>
                <span className="call-opt__label">{o.label}</span>
                <span className="call-opt__odds">
                  {fan ? 'Priced when decided' : `${Math.round(outcomeShare(data, o.id) * 100)}% of IPL reviews · up to +${Math.round(basePoints(data, o.id))}`}
                </span>
              </button>
            ))}
          </div>
          <p className="rules__note">Full points in the first 5 seconds, falling to half at the lock. Points only.</p>
        </div>
      )}
    </CallSheet>
  );
}

const SCAN_MS = 2400;
const SHOW_MS = 2600;

/**
 * The third umpire: scanning lines, then a large OUT or NOT OUT. Shown in the top layer after the
 * calls lock, and over the sheet's backdrop. Reduced motion: no scanning, the result appears at once.
 */
export function ThirdUmpire({ drs, onReveal, onFinish }) {
  const c = drs.current;
  const phase = c && (c.phase === 'scan' || c.phase === 'reveal') ? c.phase : null;
  const layer = useRef(null);
  const canPop = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
  const id = c?.id;
  const shown = Boolean(phase);
  useEffect(() => {
    const el = layer.current;
    if (!el || !canPop) return;
    if (shown && !el.matches(':popover-open')) el.showPopover();
    if (!shown && el.matches(':popover-open')) el.hidePopover();
  }, [shown, id, canPop]);

  useEffect(() => {
    if (phase === 'scan') {
      const t = setTimeout(onReveal, reducedMotion() ? 500 : SCAN_MS);
      return () => clearTimeout(t);
    }
    if (phase === 'reveal') {
      const t = setTimeout(onFinish, reducedMotion() ? 2200 : SHOW_MS);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [phase, id, onReveal, onFinish]);

  if (!c) return null;
  const entry = c.entry;
  const void_ = entry?.void;
  const final = c.review.final ? decisionText(c.review.final) : null;
  const says = phase === 'scan' ? 'The third umpire is checking.' : void_ ? entry.text : `The third umpire's decision: ${final}. ${c.review.outcome === 'stands' ? 'The on-field call stands.' : 'The on-field call is overturned.'}`;
  return (
    <div ref={layer} className={`umpire-layer${canPop ? '' : ' umpire-layer--plain'}`} {...(canPop ? { popover: 'manual' } : {})} hidden={!shown}>
      {shown && (
        <div className={`umpire umpire--${phase}${phase === 'reveal' && !void_ ? ` umpire--${c.review.final}` : ''}`}>
          <p className="umpire__kicker">Third umpire{c.review.simulated ? ' · simulated review' : ''}</p>
          <p className="umpire__who">{c.review.batter} vs {c.review.bowler}</p>
          {phase === 'scan' && (
            <div className="umpire__scan" aria-hidden="true">
              <span /><span /><span /><span />
            </div>
          )}
          {phase === 'scan' && <p className="umpire__wait">Checking</p>}
          {phase === 'reveal' && (void_ ? <p className="umpire__void">{entry.text}</p> : <p className="umpire__result">{final}</p>)}
          {phase === 'reveal' && !void_ && <p className="umpire__sub">{c.review.outcome === 'stands' ? 'Decision stands' : 'Decision overturned'}</p>}
          <p className="sr-only" role="status" aria-live="assertive">{says}</p>
        </div>
      )}
    </div>
  );
}
