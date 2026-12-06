export const TABS = [
  { id: 'match', label: 'Match' },
  { id: 'chat', label: 'Chat' },
  { id: 'board', label: 'Leaderboard' },
  { id: 'calls', label: 'Calls' },
];

/** The bottom tab bar in a room. `unread` shows a count on Chat. */
export function TabBar({ tab, onTab, unread }) {
  return (
    <nav className="tabbar" aria-label="Room sections">
      {TABS.map((t) => (
        <button key={t.id} type="button" className="tabbar__tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => onTab(t.id)}>
          <span>{t.label}</span>
          {t.id === 'chat' && unread > 0 && (
            <span className="tabbar__badge" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>
          )}
        </button>
      ))}
    </nav>
  );
}
