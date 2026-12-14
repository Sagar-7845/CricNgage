// Free hosting puts a server to sleep when nobody uses it, and waking it can take up to a minute.
// This asks the server "are you there?" until it answers, and tells the screens what to show.
// No React; the client, the waiting and the clock are passed in for tests.

export const SLOW_AFTER_MS = 3000; // no answer by now: say the server is waking
export const RETRY_MS = 3000;
export const GIVE_UP_MS = 90000;
const TRY_MS = 10000; // how long one attempt may take

/** Words for the chip and the panel. */
export const SERVER_LABELS = { checking: 'Connecting', waking: 'Waking the server', ready: 'Server ready', down: 'Server not reachable' };

export function createWaker({ api, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)), setTimer = setTimeout, clearTimer = clearTimeout }) {
  let state = { status: 'checking' };
  let running = null; // one round of asking at a time, shared by everyone who needs it
  const listeners = new Set();

  function set(status) {
    if (state.status === status) return;
    state = { status };
    listeners.forEach((l) => l());
  }

  /** Any answer below 500 means the server is up (an older one has no /ping and says 404). */
  async function answers() {
    try {
      await api.open('GET', '/ping', { timeout: TRY_MS });
      return true;
    } catch (e) {
      return e.status > 0 && e.status < 500;
    }
  }

  async function ask() {
    // a "ready" server stays "ready" while we check again, unless it is slow or fails
    if (state.status === 'down') set('checking');
    const started = now();
    const slow = setTimer(() => set('waking'), SLOW_AFTER_MS);
    try {
      for (;;) {
        if (await answers()) {
          set('ready');
          return true;
        }
        if (now() - started >= GIVE_UP_MS) {
          set('down');
          return false;
        }
        set('waking');
        await wait(RETRY_MS);
      }
    } finally {
      clearTimer(slow);
    }
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Ask until the server answers or we give up. Resolves to true or false, never throws. */
    wake() {
      running ??= ask().finally(() => {
        running = null;
      });
      return running;
    },
  };
}
