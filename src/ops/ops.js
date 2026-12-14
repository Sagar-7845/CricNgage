// The calls behind the "Under the hood" page. The key is typed in by the person, lives only in
// the page's memory and is sent in a header. It is never stored and is not part of the build.

export const LAB_ATTEMPTS = 200;
export const MAX_ATTEMPTS = 500;
const LAB_TIMEOUT_MS = 120000; // hundreds of attempts, one after another, on a slow free database

export const hoodRoute = (hash) => String(hash ?? '') === '#/hood';

export const clampAttempts = (value) => Math.min(MAX_ATTEMPTS, Math.max(1, Math.round(Number(value) || LAB_ATTEMPTS)));

export function createOps(api, key) {
  const headers = { 'X-Ops-Key': key };
  const read = (path) => api.open('GET', path, { headers });
  return {
    counters: () => read('/ops/counters'),
    checks: () => read('/ops/checks'),
    lab: (attempts) => api.open('POST', '/ops/lab', { headers, body: { attempts: clampAttempts(attempts) }, timeout: LAB_TIMEOUT_MS }),
  };
}

/** Why a request failed, in plain words. `error` is an ApiError. */
export function opsProblem(error) {
  if (error?.status === 403) return 'Wrong key.';
  if (error?.status === 404) return 'This page is switched off: the server has no OPS_KEY of 16 characters or more.';
  if (error?.status === 409) return 'A lab run is already in progress.';
  if (error?.status === 0 || (error?.status >= 502 && error?.status <= 504)) return 'The server is waking up or cannot be reached. Try again in a moment.';
  return error?.detail ?? 'That did not work.';
}
