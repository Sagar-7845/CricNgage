import { describe, expect, it } from 'vitest';
import { GIVE_UP_MS, createWaker } from './wake.js';

/** A pretend server that answers from a list, one entry per attempt. */
function setup(replies) {
  const clock = { now: 0 };
  const timers = [];
  let attempts = 0;
  const api = {
    open: async () => {
      const reply = replies[Math.min(attempts++, replies.length - 1)];
      if (reply === 'slow') {
        timers.forEach((t) => t()); // the "this is slow" timer goes off while we wait
        return { status: 'ok' };
      }
      if (reply === 'ok') return { status: 'ok' };
      throw Object.assign(new Error('no'), { status: reply });
    },
  };
  const waker = createWaker({ api, now: () => clock.now, wait: async (ms) => { clock.now += ms; }, setTimer: (fn) => timers.push(fn), clearTimer: () => timers.pop() });
  const seen = [];
  waker.subscribe(() => seen.push(waker.getState().status));
  return { waker, seen, clock, attempts: () => attempts };
}

describe('waking the server', () => {
  it('is ready at once when the server answers', async () => {
    const t = setup(['ok']);
    expect(await t.waker.wake()).toBe(true);
    expect(t.seen).toEqual(['ready']);
  });

  it('says it is waking when the first answer is slow', async () => {
    const t = setup(['slow']);
    await t.waker.wake();
    expect(t.seen).toEqual(['waking', 'ready']);
  });

  it('retries by itself while the server is unreachable or starting', async () => {
    const t = setup([0, 502, 503, 'ok']);
    expect(await t.waker.wake()).toBe(true);
    expect(t.attempts()).toBe(4);
    expect(t.seen).toEqual(['waking', 'ready']);
  });

  it('gives up after a while without throwing, and can be tried again', async () => {
    const t = setup([0]);
    expect(await t.waker.wake()).toBe(false);
    expect(t.waker.getState().status).toBe('down');
    expect(t.clock.now).toBeGreaterThanOrEqual(GIVE_UP_MS);
    const before = t.attempts();
    await t.waker.wake();
    expect(t.attempts()).toBeGreaterThan(before);
    expect(t.seen.slice(2, 3)).toEqual(['checking']);
  });

  it('takes an answer like "not found" as awake', async () => {
    const t = setup([404]);
    expect(await t.waker.wake()).toBe(true);
  });

  it('asks only once when several screens ask together, and stays ready on a re-check', async () => {
    const t = setup(['ok']);
    await Promise.all([t.waker.wake(), t.waker.wake()]);
    expect(t.attempts()).toBe(1);
    await t.waker.wake();
    expect(t.seen).toEqual(['ready']); // no flicker back to "connecting"
  });
});
