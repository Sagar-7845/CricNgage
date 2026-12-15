// The profile chip in the top bar (live app with a server only, never in the Demo Tour).
// It shows your name, your rank and your points on the server. Its menu has Save my tickets and
// Sign in (for a guest), My tickets, Rename and Sign out.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { waker } from '../../api/index.js';
import { leftBehind } from '../../profile/account.js';
import { MATCH_POINTS_LABEL, MATCH_POINTS_SHORT, RANK_POINTS_LABEL, RANK_POINTS_SHORT, RANK_RULE } from '../../profile/labels.js';
import { NAME_MAX } from '../../profile/profile.js';
import { RANKS } from '../../profile/rank.js';
import { askForTickets, onOpenProfile, profile } from '../../profile/shared.js';
import { IconChevron, IconExit, IconSave, IconSignIn, IconTicket } from '../icons.jsx';
import { ResponsiveSheet } from '../ui/ResponsiveSheet.jsx';
import { AccountForm, GuestSignOut, RoomSignOut } from './AccountForms.jsx';

const initial = (name) => (name ?? 'G').trim().charAt(0).toUpperCase() || 'G';

const TITLES = { menu: 'Your profile', rename: 'Rename', create: 'Save my tickets', signin: 'Sign in', 'guest-out': 'Sign out', confirm: 'Sign out' };

/**
 * matchPoints: your points in this match on this device (the points ledger), shown for context
 * room: null in solo, or { code, isHost, leave } in a room
 * onTickets: open the Experiences page
 */
export function ProfileChip({ matchPoints, room, onTickets }) {
  const me = useSyncExternalStore(profile.subscribe, profile.getState);
  const server = useSyncExternalStore(waker.subscribe, waker.getState);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('menu'); // 'menu' | 'rename' | 'create' | 'signin' | 'guest-out' | 'confirm'

  // load once the server is awake, and again when your match points change (a call may have paid)
  useEffect(() => {
    if (server.status === 'ready') profile.load();
  }, [server.status, matchPoints]);

  // other screens (the display name question) can open the sheet on a view
  useEffect(() => onOpenProfile((next) => {
    profile.clearMessage();
    setView(next);
    setOpen(true);
  }), []);

  const name = me.name ?? 'Guest';
  const account = Boolean(me.username);
  const leaving = leftBehind(me, profile.holding());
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

  // a guest is warned first; then a room member is warned about leaving the room
  const startSignOut = () => {
    if (!account) show('guest-out');
    else if (room) show('confirm');
    else signOut();
  };

  async function submitAccount(username, password) {
    const done = view === 'signin'
      ? await profile.signIn(username, password, room ? () => room.leave() : undefined)
      : await profile.saveAccount(username, password);
    if (done) setView('menu'); // keep the message on screen
  }

  return (
    <>
      <button
        type="button"
        className="profile-chip"
        aria-label={`Profile: ${name}, ${me.rank.name}, ${me.points} rank points from room calls, ${matchPoints} points this match${account ? `, signed in as ${me.username}` : ', guest'}`}
        onClick={() => {
          setOpen(true);
          profile.load();
        }}
      >
        <span className="profile-chip__avatar" aria-hidden="true">{initial(me.name)}</span>
        <ChipText name={name} rank={me.rank} rankPoints={me.points} matchPoints={matchPoints} />
        <span className="profile-chip__more" aria-hidden="true"><IconChevron /></span>
      </button>
      <ResponsiveSheet open={open} onOpenChange={(o) => (o ? setOpen(true) : close())} title={TITLES[view] ?? 'Your profile'} className="profile-sheet">
        <div className="profile-sheet__body">
          <header className="profile-sheet__head">
            <span className="profile-chip__avatar profile-chip__avatar--big" aria-hidden="true">{initial(me.name)}</span>
            <div>
              <p className="profile-sheet__name">{name}</p>
              <p className="profile-sheet__rank">{me.rank.name}</p>
              <p className="profile-sheet__who">{account ? `Signed in as ${me.username}` : 'Guest: not saved'}</p>
            </div>
          </header>
          <div aria-live="polite">{me.message && <p className={`exp-notice exp-notice--${me.message.kind === 'ok' ? 'held' : 'error'}`}>{me.message.text}</p>}</div>

          {view === 'menu' && (
            <>
              <Ladder rank={me.rank} />
              <PointsNote rankPoints={me.points} matchPoints={matchPoints} />
              <ul className="profile-menu">
                {!account && (
                  <>
                    <li>
                      <button type="button" className="profile-menu__item profile-menu__item--key" onClick={() => show('create')}>
                        <IconSave /> <span>Save my tickets</span> <IconChevron />
                      </button>
                    </li>
                    <li>
                      <button type="button" className="profile-menu__item" onClick={() => show('signin')}>
                        <IconSignIn /> <span>Sign in</span> <IconChevron />
                      </button>
                    </li>
                  </>
                )}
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
                  <button type="button" className="profile-menu__item profile-menu__item--danger" disabled={me.busy === 'sign-out'} onClick={startSignOut}>
                    <IconExit /> <span>{me.busy === 'sign-out' ? 'Signing out…' : 'Sign out'}</span>
                  </button>
                </li>
              </ul>
            </>
          )}
          {view === 'rename' && <RenameForm current={me.name ?? ''} busy={me.busy === 'rename'} onCancel={() => show('menu')} onSave={async (n) => (await profile.rename(n)) && setView('menu')} />}
          {(view === 'create' || view === 'signin') && (
            <AccountForm
              key={view}
              mode={view}
              canCreate={!account}
              leaving={leaving}
              room={room}
              busy={me.busy}
              onMode={show}
              onCancel={() => show('menu')}
              onSubmit={submitAccount}
            />
          )}
          {view === 'guest-out' && (
            <GuestSignOut
              leaving={leaving}
              busy={me.busy === 'sign-out'}
              onSave={() => show('create')}
              onSignOut={() => (room ? show('confirm') : signOut())}
              onCancel={() => show('menu')}
            />
          )}
          {view === 'confirm' && room && <RoomSignOut room={room} busy={me.busy === 'sign-out'} onConfirm={signOut} onCancel={() => show('menu')} />}
        </div>
      </ResponsiveSheet>
    </>
  );
}

/** The chip's text: name, then rank with its server points, then this match's points. */
export function ChipText({ name, rank, rankPoints, matchPoints }) {
  return (
    <span className="profile-chip__text">
      <span className="profile-chip__name">{name}</span>
      <span className="profile-chip__rank">{rank.name} · {rankPoints} {RANK_POINTS_SHORT}</span>
      <span className="profile-chip__rank">{MATCH_POINTS_SHORT}: {matchPoints}</span>
    </span>
  );
}

/** The two kinds of points in the profile sheet, each with its label, and the rule for the rank. */
export function PointsNote({ rankPoints, matchPoints }) {
  return (
    <div className="profile-sheet__note">
      <p className="profile-sheet__note">{RANK_POINTS_LABEL}: <strong>{rankPoints}</strong></p>
      <p className="profile-sheet__note">{MATCH_POINTS_LABEL}: <strong>{matchPoints}</strong></p>
      <p className="profile-sheet__note">{RANK_RULE}</p>
    </div>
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
        <span>Display name (shown on your tickets and leaderboards)</span>
        <input className="field" value={value} maxLength={NAME_MAX} autoComplete="off" onChange={(e) => setValue(e.target.value)} />
      </label>
      <button type="submit" className="btn btn--primary btn--wide" disabled={busy || !value.trim()}>{busy ? 'Saving…' : 'Save name'}</button>
      <button type="button" className="btn btn--ghost btn--wide" onClick={onCancel}>Cancel</button>
    </form>
  );
}
