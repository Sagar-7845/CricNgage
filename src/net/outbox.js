// A small in-order outbox for room writes made while the connection is down (chat, reactions, calls).
// Pure: the caller passes the send function and the current time.

export const createOutbox = () => [];

/** Add an item `{ id, kind, run, lockAt? }`. `lockAt` (server-adjusted ms) is when it stops being accepted. */
export const enqueue = (box, item) => [...box, item];

/**
 * Send what is queued, oldest first. An item whose lock time has passed is dropped (listed in
 * `expired`); the first send that fails stops the run and stays queued with everything after it.
 */
export async function flush(box, now, send = (item) => item.run()) {
  const sent = [];
  const expired = [];
  let i = 0;
  for (; i < box.length; i++) {
    const item = box[i];
    if (item.lockAt != null && now >= item.lockAt) {
      expired.push(item);
      continue;
    }
    try {
      await send(item);
      sent.push(item);
    } catch {
      break;
    }
  }
  return { rest: box.slice(i), sent, expired };
}

/** One short line for calls that were too late, or null. */
export function expiredNote(expired) {
  const n = expired.filter((e) => e.kind === 'call').length;
  if (n === 0) return null;
  return n === 1 ? 'One queued call was too late and was not sent.' : `${n} queued calls were too late and were not sent.`;
}
