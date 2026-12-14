// Account rules, the same as the server's (server/app/accounts.py), so a form can explain a
// problem before sending anything. The server still checks everything itself.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
const USERNAME = /^[A-Za-z0-9_]{3,20}$/;

/** Said on every account screen: what an account here does not have. */
export const NOT_INCLUDED = 'No email is asked for, so there is no email check and no password reset, and no Google sign-in. Keep your password safe: if you lose it, the account cannot be recovered.';

export function usernameProblem(text) {
  return USERNAME.test(String(text ?? '').trim()) ? null : `A username is ${USERNAME_MIN} to ${USERNAME_MAX} letters, digits or underscores.`;
}

export function passwordProblem(text) {
  const length = String(text ?? '').length;
  if (length < PASSWORD_MIN) return `A password needs at least ${PASSWORD_MIN} characters.`;
  if (length > PASSWORD_MAX) return `A password can be at most ${PASSWORD_MAX} characters.`;
  return null;
}

/**
 * What a guest would leave behind by signing in to another account or signing out:
 * paid tickets, server points and a held place. Nothing for a saved account.
 */
export function leftBehind({ username, tickets = 0, points = 0 }, holding = false) {
  if (username) return null;
  const parts = [];
  if (tickets > 0) parts.push(`${tickets} ticket${tickets === 1 ? '' : 's'}`);
  if (holding) parts.push('1 held place');
  if (points > 0) parts.push(`${points} points`);
  return parts.length ? parts.join(', ').replace(/, ([^,]*)$/, ' and $1') : null;
}
