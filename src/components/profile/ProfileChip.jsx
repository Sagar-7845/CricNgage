// The profile chip in the top bar (live app with a server only, never in the Demo Tour).
// It shows your guest name, your rank and your points on the server. Its menu has
// My tickets, Rename and Sign out.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { waker } from '../../api/index.js';
import { NAME_MAX } from '../../profile/profile.js';
import { RANKS } from '../../profile/rank.js';
import { askForTickets, profile } from '../../profile/shared.js';
import { IconChevron, IconExit, IconTicket } from '../icons.jsx';
import { ResponsiveSheet } from '../ui/ResponsiveSheet.jsx';

const initial = (name) => (name ?? 'G').trim().charAt(0).toUpperCase() || 'G';

/**
 * matchPoints: your points in this match on this device (the points ledger), shown for context
 * room: null in solo, or { code, isHost, leave } in a room
 * onTickets: open the Experiences page
 */
export function ProfileChip({ matchPoints, room, onTickets }) {
  const me = useSyncExternalStore(profile.subscribe, profile.getState);
  const server = useSyncExternalStore(waker.subscribe, waker.getState);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('menu'); // 'menu' | 'rename' | 'confirm'

  // load once the server is awake, and again when your match points change (a call may have paid)
  useEffect(() => {
    if (server.status === 'ready') profile.load();
  }, [server.status, matchPoints]);

  const name = me.name ?? 'Guest';
  const show = (next) => {
    profile.clearMessage();
    setView(next);
  };
  const close = () => {
    setOpen(false);
    show('menu');
  };

  async function signOut() {
    if (room) await room.leave(); // hands the host role on first, using the old login
    await profile.signOut();
    setView('menu'); // keep the "Signed out" message on screen
  }

  return (
    <>
      <button
        type="button"
        className="profile-chip"
        aria-label={`Profile: ${name}, ${me.rank.name}, ${me.points} points`}
        onClick={() => {
          setOpen(true);
          profile.load();
        }}
      >
        <span className="profile-chip__avatar" aria-hidden="true">{initial(me.name)}</span>
        <span className="profile-chip__text">
          <span className="profile-chip__name">{name}</span>
          <span className="profile-chip__rank">{me.rank.name} · {me.points} pts</span>
        </span>
        <span className="profile-chip__more" aria-hidden="true"><IconChevron /></span>
      </button>
      <ResponsiveSheet open={open} onOpenChange={(o) => (o ? setOpen(true) : close())} title="Your profile" className="profile-sheet">
        <div className="profile-sheet__body">
          <header className="profile-sheet__head">
            <span className="profile-chip__avatar profile-chip__avatar--big" aria-hidden="true">{initial(me.name)}</span>
            <div>
              <p className="profile-sheet__name">{name}</p>
              <p className="profile-sheet__rank">{me.rank.name}</p>
            </div>
          </header>
          <Ladder rank={me.rank} />
          <p className="profile-sheet__note">
            Rank points: <strong>{me.points}</strong>, won on the server (Next Over Call and Milestone Call in rooms, every room counted).
            {' '}This match on this device: {matchPoints} points, which do not count towards the rank.
          </p>
          <div aria-live="polite">{me.message && <p className={`exp-notice exp-notice--${me.message.kind === 'ok' ? 'held' : 'error'}`}>{me.message.text}</p>}</div>

          {view === 'menu' && (
            <ul className="profile-menu">
              <li>
                <button type="button" className="profile-menu__item" onClick={() => { askForTickets(); close(); onTickets(); }}>
                  <IconTicket /> <span>My tickets</span> <IconChevron />
                </button>
              </li>
              <li>
                <button type="button" className="profile-menu__item" onClick={() => show('rename')}>
                  <span className="profile-menu__glyph" aria-hidden="true">Aa</span> <span>Rename</span> <IconChevron />
                </button>
              </li>
              <li>
                <button type="button" className="profile-menu__item profile-menu__item--danger" disabled={me.busy === 'sign-out'} onClick={() => (room ? show('confirm') : signOut())}>
                  <IconExit /> <span>{me.busy === 'sign-out' ? 'Signing out…' : 'Sign out'}</span>
                </button>
              </li>
            </ul>
          )}
          {view === 'rename' && <RenameForm current={me.name ?? ''} busy={me.busy === 'rename'} onCancel={() => show('menu')} onSave={async (n) => (await profile.rename(n)) && setView('menu')} />}
          {view === 'confirm' && room && (
            <div className="profile-confirm">
              <p>
                {room.isHost
                  ? `You are the host of room ${room.code}. Signing out leaves the room first and passes the host role to another member, so the room's calls keep scoring.`
                  : `Signing out leaves room ${room.code}.`}
              </p>
              <button type="button" className="btn btn--primary btn--wide" disabled={me.busy === 'sign-out'} onClick={signOut}>
                {me.busy === 'sign-out' ? 'Signing out…' : 'Leave room and sign out'}
              </button>
              <button type="button" className="btn btn--ghost btn--wide" onClick={() => show('menu')}>Cancel</button>
            </div>
          )}
        </div>
      </ResponsiveSheet>
    </>
  );
}

/** The whole ladder, with your rung marked and what the next one needs. */
function Ladder({ rank }) {
  return (
    <div className="ladder">
      <ol className="ladder__steps" aria-label="Rank ladder">
        {RANKS.map((r) => (
          <li key={r.name} className={`ladder__step${r.name === rank.name ? ' ladder__step--me' : ''}${rank.points >= r.min ? ' ladder__step--done' : ''}`} aria-current={r.name === rank.name ? 'step' : undefined}>
            <span className="ladder__name">{r.name}</span>
            <span className="ladder__min">{r.min}</span>
          </li>
        ))}
      </ol>
      <p className="ladder__next">{rank.next ? `${rank.toNext} more points to ${rank.next.name}` : 'Top of the ladder'}</p>
    </div>
  );
}

function RenameForm({ current, busy, onSave, onCancel }) {
  const [value, setValue] = useState(current);
  return (
    <form
      className="find-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(value);
      }}
    >
      <label className="find-form__field">
        <span>Guest name (shown on your tickets and leaderboards)</span>
        <input className="field" value={value} maxLength={NAME_MAX} autoComplete="off" onChange={(e) => setValue(e.target.value)} />
      </label>
      <button type="submit" className="btn btn--primary btn--wide" disabled={busy || !value.trim()}>{busy ? 'Saving…' : 'Save name'}</button>
      <button type="button" className="btn btn--ghost btn--wide" onClick={onCancel}>Cancel</button>
    </form>
  );
}
