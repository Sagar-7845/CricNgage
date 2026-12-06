import { FanAvatar } from '../avatars/FanAvatar.jsx';
import { useState } from 'react';
import { shareLink, whatsappLink } from '../../rooms/code.js';
import { teamCode, teamSlug } from '../../match/preferences.js';

/** The room card on the Match tab: code, share buttons and members grouped by team with presence. */
export function RoomPanel({ room, onLeave }) {
  const [copied, setCopied] = useState(false);
  const link = shareLink(room.code, window.location.origin);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', link);
    }
  }

  return (
    <section className="panel room-card" aria-labelledby="room-h">
      <div className="room-card__head">
        <div>
          <h2 id="room-h" className="panel__title">Room</h2>
          <p className="room-card__code" aria-label={`Room code ${room.code.split('').join(' ')}`}>{room.code}</p>
        </div>
        <button type="button" className="btn btn--ghost btn--s" onClick={onLeave}>Leave</button>
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn--primary btn--s" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
        <a className="btn btn--ghost btn--s" href={whatsappLink(room.code, window.location.origin, room.team)} target="_blank" rel="noreferrer">
          Share on WhatsApp
        </a>
      </div>
      {room.groups.map((g) => (
        <div key={g.team} className="members" data-team={teamSlug(g.team)}>
          <h3 className="members__team">
            <span className="team-dot" aria-hidden="true" />
            {teamCode(g.team)} <span className="members__count">{g.members.length}</span>
          </h3>
          {g.members.length === 0 ? (
            <p className="members__none">Nobody yet</p>
          ) : (
            <ul>
              {g.members.map((m) => (
                <li key={m.id} className={m.online ? 'is-online' : 'is-offline'}>
                  <FanAvatar team={m.team ?? g.team} name={m.nickname} size={28} />
                <span className="presence" aria-hidden="true" />
                  <span className="members__name">{m.nickname}{m.id === room.me ? ' (you)' : ''}</span>
                  {m.id === room.hostId && <span className="members__host">Host</span>}
                  <span className="sr-only">{m.online ? 'online' : 'away'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </section>
  );
}
