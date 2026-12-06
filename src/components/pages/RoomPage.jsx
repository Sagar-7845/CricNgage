import { useState } from 'react';
import { ChatTab } from '../rooms/ChatTab.jsx';
import { LeaderboardTab } from '../rooms/LeaderboardTab.jsx';

const VIEWS = [
  { id: 'chat', label: 'Chat' },
  { id: 'board', label: 'Leaderboard' },
  { id: 'members', label: 'Members' },
];

/**
 * Room: chat, leaderboard and members. When the side panel already shows the chat (mid and wide
 * screens), this page keeps the full leaderboard and the members.
 */
export function RoomPage({ room, members, onRead, matchOver, chatInPanel, solo }) {
  const [view, setView] = useState('chat');
  if (!room) return <div className="page page--room">{solo}</div>;
  if (chatInPanel) {
    return (
      <div className="page page--room">
        <LeaderboardTab standings={room.standings} me={room.me} matchOver={matchOver} embedded />
        {members}
      </div>
    );
  }
  return (
    <div className="page page--room">
      <div className="segmented" role="tablist" aria-label="Room sections">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" role="tab" id={`room-tab-${v.id}`} aria-selected={view === v.id} aria-controls={`room-view-${v.id}`} className="segmented__btn" onClick={() => setView(v.id)}>
            {v.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`room-view-${view}`} aria-labelledby={`room-tab-${view}`}>
        {view === 'chat' && <ChatTab room={room} onRead={onRead} embedded />}
        {view === 'board' && <LeaderboardTab standings={room.standings} me={room.me} matchOver={matchOver} embedded />}
        {view === 'members' && members}
      </div>
    </div>
  );
}
