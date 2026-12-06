import { useState } from 'react';
import { ChatTab } from '../rooms/ChatTab.jsx';
import { CompactBoard } from '../rooms/LeaderboardTab.jsx';
import { IconChat, IconChevron } from '../icons.jsx';

/** Room chat with a compact leaderboard above it: the right column on wide screens, the side panel on mid. */
export function SidePanel({ room, onRead, empty = null }) {
  if (!room) return <div className="stack">{empty}</div>;
  return (
    <div className="side">
      <CompactBoard standings={room.standings} me={room.me} />
      <section className="group side__chat" aria-labelledby="side-chat-h">
        <h2 id="side-chat-h" className="group__title">Room chat</h2>
        <ChatTab room={room} onRead={onRead} embedded />
      </section>
    </div>
  );
}

/** The mid-width panel: collapses to a slim strip. */
export function CollapsiblePanel({ children, unread = 0 }) {
  const [open, setOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1000);
  return (
    <aside className={`shell__aside${open ? '' : ' is-collapsed'}`} aria-label="Room panel">
      <button type="button" className="aside__toggle" aria-expanded={open} aria-label={open ? 'Hide room panel' : 'Show room panel'} title={open ? 'Hide room panel' : 'Show room panel'} onClick={() => setOpen((o) => !o)}>
        {open ? <IconChevron /> : <IconChat />}
        {!open && unread > 0 && <span className="nav__badge" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && <div className="aside__body">{children({ open })}</div>}
    </aside>
  );
}
