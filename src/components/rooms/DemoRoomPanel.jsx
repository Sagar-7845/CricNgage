import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { shareLink } from '../../rooms/code.js';
import { teamCode, teamSlug } from '../../match/preferences.js';

export const DEMO_BANNER = "Demo room: you're watching with 4 simulated fans. In Live Match, friends join through a shared link.";

const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** A QR code for a link, drawn in the app's own colours. */
function Qr({ link }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(link, { margin: 2, width: 220, color: { dark: cssVar('--c-pitch'), light: cssVar('--c-cream') } }).then((u) => live && setSrc(u));
    return () => {
      live = false;
    };
  }, [link]);
  return src ? <img className="invite__qr" src={src} width="220" height="220" alt={`QR code for ${link}`} /> : null;
}

/**
 * "Invite a real friend": creates a real Firebase room and shows its link and a QR code, so a
 * reviewer can test true multiplayer from another phone. The demo room itself stays local.
 */
function InviteFriend({ invite }) {
  const [state, setState] = useState({ phase: 'idle', code: null, error: '' });
  const [copied, setCopied] = useState(false);
  async function create() {
    setState({ phase: 'busy', code: null, error: '' });
    try {
      setState({ phase: 'ready', code: await invite.create(), error: '' });
    } catch {
      setState({ phase: 'idle', code: null, error: 'Could not create a real room. Check your connection and try again.' });
    }
  }
  const link = state.code ? shareLink(state.code, window.location.origin) : '';
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', link);
    }
  }
  if (!invite.available) {
    return <p className="rules__note">Real rooms are not set up on this copy of CricNgage (no Firebase settings), so "Invite a real friend" is unavailable. The demo room above works without them.</p>;
  }
  return (
    <div className="invite">
      {state.phase !== 'ready' && (
        <button type="button" className="btn btn--primary btn--s" disabled={state.phase === 'busy'} onClick={create}>
          {state.phase === 'busy' ? 'Creating a real room…' : 'Invite a real friend'}
        </button>
      )}
      {state.error && <p className="form__error" role="alert">{state.error}</p>}
      {state.phase === 'ready' && (
        <div className="invite__box">
          <p className="rules__note">A real room, {state.code}, now exists. Send this link or let a friend scan the code. They join as a fan; you can open the room on this device too.</p>
          <p className="room-card__code" aria-label={`Room code ${state.code.split('').join(' ')}`}>{state.code}</p>
          <p className="invite__link"><a href={link}>{link}</a></p>
          <Qr link={link} />
          <div className="btn-row">
            <button type="button" className="btn btn--ghost btn--s" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
            <button type="button" className="btn btn--primary btn--s" onClick={() => invite.open(state.code)}>Open this room on this device</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The Demo room card on the Match tab: the banner, the four bots by team, and the invite button. */
export function DemoRoomPanel({ room, invite }) {
  return (
    <section className="panel room-card room-card--demo" aria-labelledby="room-h">
      <div className="room-card__head">
        <div>
          <h2 id="room-h" className="panel__title">Demo room</h2>
        </div>
      </div>
      <p className="demo-banner" role="note">{DEMO_BANNER}</p>
      {room.groups.map((g) => (
        <div key={g.team} className="members" data-team={teamSlug(g.team)}>
          <h3 className="members__team">
            <span className="team-dot" aria-hidden="true" />
            {teamCode(g.team)} <span className="members__count">{g.members.length}</span>
          </h3>
          <ul>
            {g.members.map((m) => (
              <li key={m.id} className="is-online">
                <span className="presence" aria-hidden="true" />
                <span className="members__name">{m.nickname}{m.id === room.me ? ' (you)' : ''}</span>
                {m.bot && <span className="members__host">Bot</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <InviteFriend invite={invite} />
    </section>
  );
}
