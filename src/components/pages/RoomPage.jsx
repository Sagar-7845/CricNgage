import * as Tabs from '@radix-ui/react-tabs';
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
    <Tabs.Root className="page page--room" defaultValue="chat">
      <Tabs.List className="segmented" aria-label="Room sections">
        {VIEWS.map((v) => (
          <Tabs.Trigger key={v.id} value={v.id} className="segmented__btn">{v.label}</Tabs.Trigger>
        ))}
      </Tabs.List>
      <Tabs.Content value="chat"><ChatTab room={room} onRead={onRead} embedded /></Tabs.Content>
      <Tabs.Content value="board"><LeaderboardTab standings={room.standings} me={room.me} matchOver={matchOver} embedded /></Tabs.Content>
      <Tabs.Content value="members">{members}</Tabs.Content>
    </Tabs.Root>
  );
}
