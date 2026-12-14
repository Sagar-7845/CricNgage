// The account screens inside the profile sheet: sign in / create account, the guest sign-out
// warning and the room warning. Plain components with props only, so they can be drawn in tests.
import { useState } from 'react';
import { NOT_INCLUDED, PASSWORD_MIN, USERNAME_MAX } from '../../profile/account.js';
import { NAME_MAX } from '../../profile/profile.js';

/**
 * mode: 'signin' (sign in to a saved account) or 'create' (save this guest as an account)
 * canCreate: false for a saved account, which cannot make a second one
 * leaving: what this guest would leave behind by signing in ("1 ticket and 10 points"), or null
 * room: null, or { code, isHost }: signing in leaves the room first
 */
export function AccountForm({ mode, canCreate = true, leaving = null, room = null, busy, onSubmit, onMode, onCancel }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const signIn = mode === 'signin';
  const working = busy === (signIn ? 'sign-in' : 'save');

  return (
    <div className="account">
      {canCreate && (
        <div className="account__tabs" role="tablist" aria-label="Sign in or create an account">
          <button type="button" role="tab" aria-selected={signIn} className={`account__tab${signIn ? ' account__tab--on' : ''}`} onClick={() => onMode('signin')}>Sign in</button>
          <button type="button" role="tab" aria-selected={!signIn} className={`account__tab${!signIn ? ' account__tab--on' : ''}`} onClick={() => onMode('create')}>Create account</button>
        </div>
      )}
      <p className="account__lead">
        {signIn
          ? 'Sign in to get your saved tickets, points and rank back on this device.'
          : 'Save this guest as an account: your tickets, points and rooms stay exactly as they are, and you can sign in to them on any device.'}
      </p>
      {signIn && leaving && (
        <div className="exp-notice exp-notice--error" role="alert">
          <p>Signing in leaves this guest behind, with its {leaving}. A guest cannot be recovered.</p>
          <button type="button" className="btn btn--ghost btn--wide" onClick={() => onMode('create')}>Save my tickets first</button>
        </div>
      )}
      {signIn && room && (
        <p className="exp-notice exp-notice--held">
          {room.isHost
            ? `Signing in leaves room ${room.code} first and passes the host role to another member.`
            : `Signing in leaves room ${room.code} first.`}
        </p>
      )}
      <form
        className="find-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(username, password);
        }}
      >
        <label className="find-form__field">
          <span>Username</span>
          <input className="field" name="username" value={username} maxLength={USERNAME_MAX} autoComplete="username" autoCapitalize="none" spellCheck={false} onChange={(e) => setUsername(e.target.value)} />
          {!signIn && <small className="account__hint">3 to 20 letters, digits or underscores.</small>}
        </label>
        <label className="find-form__field">
          <span>Password</span>
          <input className="field" name="password" type={reveal ? 'text' : 'password'} value={password} autoComplete={signIn ? 'current-password' : 'new-password'} onChange={(e) => setPassword(e.target.value)} />
          {!signIn && <small className="account__hint">At least {PASSWORD_MIN} characters.</small>}
        </label>
        <label className="account__reveal">
          <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} /> Show password
        </label>
        <button type="submit" className="btn btn--primary btn--wide" disabled={working || !username.trim() || !password}>
          {working ? (signIn ? 'Signing in…' : 'Saving…') : signIn ? 'Sign in' : 'Save my tickets'}
        </button>
        <button type="button" className="btn btn--ghost btn--wide" onClick={onCancel}>Cancel</button>
      </form>
      <p className="account__fine">{NOT_INCLUDED}</p>
    </div>
  );
}

/** A guest about to sign out: nothing can bring this guest back, so offer to save it first. */
export function GuestSignOut({ leaving, busy, onSave, onSignOut, onCancel }) {
  return (
    <div className="profile-confirm">
      <p>
        You are a guest. After signing out, this guest{leaving ? ` and its ${leaving}` : ', with any tickets and points,'} cannot be recovered on any device.
      </p>
      <button type="button" className="btn btn--primary btn--wide" onClick={onSave}>Save my tickets</button>
      <button type="button" className="btn btn--ghost btn--wide" disabled={busy} onClick={onSignOut}>{busy ? 'Signing out…' : 'Sign out anyway'}</button>
      <button type="button" className="btn btn--ghost btn--wide" onClick={onCancel}>Cancel</button>
    </div>
  );
}

/** Leaving a room before signing out (the host role is handed on). */
export function RoomSignOut({ room, busy, onConfirm, onCancel }) {
  return (
    <div className="profile-confirm">
      <p>
        {room.isHost
          ? `You are the host of room ${room.code}. Signing out leaves the room first and passes the host role to another member, so the room's calls keep scoring.`
          : `Signing out leaves room ${room.code}.`}
      </p>
      <button type="button" className="btn btn--primary btn--wide" disabled={busy} onClick={onConfirm}>{busy ? 'Signing out…' : 'Leave room and sign out'}</button>
      <button type="button" className="btn btn--ghost btn--wide" onClick={onCancel}>Cancel</button>
    </div>
  );
}

/** The first time a guest opens Experiences while still called "Guest". */
export function NameForm({ busy, onSave, onSkip, onSignIn }) {
  const [value, setValue] = useState('');
  return (
    <form
      className="find-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(value);
      }}
    >
      <p className="account__lead">It goes on your tickets and the room leaderboards. You can change it later in your profile.</p>
      <label className="find-form__field">
        <span>Display name</span>
        <input className="field" name="display-name" value={value} maxLength={NAME_MAX} autoComplete="nickname" onChange={(e) => setValue(e.target.value)} />
      </label>
      <button type="submit" className="btn btn--primary btn--wide" disabled={busy || !value.trim()}>{busy ? 'Saving…' : 'Use this name'}</button>
      <button type="button" className="btn btn--ghost btn--wide" onClick={onSkip}>Skip</button>
      {onSignIn && <button type="button" className="btn btn--ghost btn--wide" onClick={onSignIn}>I have an account: sign in</button>}
    </form>
  );
}
