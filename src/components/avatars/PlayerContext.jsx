import { createContext, useContext, useMemo } from 'react';
import { PlayerAvatar } from './PlayerAvatar.jsx';
import { rolesFromEvents, teamOfPlayer } from './roles.js';

const Ctx = createContext({ roles: new Map(), info: null });

/** Gives avatars the player roles (from the balls bowled so far) and the squads (for team colours). */
export function PlayerProvider({ events, info, children }) {
  const roles = useMemo(() => rolesFromEvents(events), [events]);
  const value = useMemo(() => ({ roles, info }), [roles, info]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** A player's avatar: team colours from the squad, role from the log. `team` overrides the squad lookup. */
export function Player({ name, team, size = 36 }) {
  const { roles, info } = useContext(Ctx);
  return <PlayerAvatar name={name} team={team ?? teamOfPlayer(info, name)} role={roles.get(name)} size={size} />;
}
