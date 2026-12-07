import { useFx } from '../../fx/fx.js';
import { teamSlug } from '../../match/preferences.js';
import { initials } from './roles.js';

const FILL = { mi: 'var(--c-mi-fill)', csk: 'var(--c-csk-fill)' };
const INK = { mi: 'var(--c-mi-ink)', csk: 'var(--c-csk-ink)' };
const TRIM = { mi: 'var(--c-mi-gold)', csk: 'var(--c-mi-fill)' };

export const teamFill = (team) => FILL[teamSlug(team ?? '')] ?? 'var(--c-default-fill)';
export const teamInk = (team) => INK[teamSlug(team ?? '')] ?? 'var(--c-default-ink)';
const teamTrim = (team) => TRIM[teamSlug(team ?? '')] ?? 'var(--c-chalk)';

const ROLE_LABEL = { bat: 'Batter', ball: 'Bowler', allround: 'All-rounder', gloves: 'Wicketkeeper' };

/** A tiny role mark: bat, ball, gloves, or both for an all-rounder. Original line art. */
function RoleIcon({ role }) {
  if (role === 'bat') return <path d="M5 19 14 7l3 2.200-9 12.200z M14 7l1.800-2.400 2.400 1.800L17 9" />;
  if (role === 'ball') return <><circle cx="12" cy="12" r="6" /><path d="M7 9c3 1.500 7 1.500 10 0M7 15c3-1.500 7-1.500 10 0" /></>;
  if (role === 'gloves') return <path d="M8 20v-8l-1-4 2-.5 1 3V5l2-.5.5 5 1-5.500 2 .5-1 6 2-3 1.500 1-2 6.500v6z" />;
  return <><path d="M4 18 11 8l2.500 1.800L7 20z" /><circle cx="17" cy="9" r="3.500" /></>;
}

/**
 * An original player avatar: a jersey silhouette in the team's colours with the player's initials
 * and a small role mark. No real photos, logos or marks.
 *  name   the player      team   the team name (colours)      role   bat | ball | allround | gloves | undefined
 */
export function PlayerAvatar({ name, team, role, size = 40, label = true }) {
  const lite = useFx().lowData; // Low-data: a plain jersey, no role mark
  const fill = teamFill(team);
  const ink = teamInk(team);
  const trim = teamTrim(team);
  const text = initials(name);
  return (
    <span className="avatar avatar--player" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label ? `${name}${role ? `, ${ROLE_LABEL[role]}` : ''}` : undefined} aria-hidden={label ? undefined : true}>
      <svg viewBox="0 0 48 48" width={size} height={size} focusable="false" aria-hidden="true">
        <path d="M17 5c1 3 3.200 4.500 7 4.500S30 8 31 5l10 5 4 10-7 3v20H10V23l-7-3 4-10z" fill={fill} stroke={trim} strokeWidth="1.600" strokeLinejoin="round" />
        <path d="M17 5c1 3 3.200 4.500 7 4.500S30 8 31 5" fill="none" stroke={trim} strokeWidth="2" strokeLinecap="round" />
        <text x="24" y="31" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="15" fill={ink}>{text}</text>
      </svg>
      {role && !lite && (
        <span className="avatar__role" style={{ '--role-ink': ink }}>
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <RoleIcon role={role} />
          </svg>
        </span>
      )}
    </span>
  );
}
