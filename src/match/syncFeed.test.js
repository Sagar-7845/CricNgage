import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSyncedFeed } from './syncFeed.js';
import { BALL_MS_AT_1X } from '../rooms/syncReplay.js';

const source = [
  { type: 'innings-start', seq: 0 },
  { type: 'ball', seq: 1 },
  { type: 'ball', seq: 2 },
  { type: 'innings-end', seq: 3 },
  { type: 'match-end', seq: 4 },
];
const parsed = { info: { teams: ['A', 'B'] }, events: source };

function setup() {
  vi.useFakeTimers();
  let now = 10_000;
  const written = [];
  const feed = createSyncedFeed(parsed, { serverNow: () => now, write: (s) => written.push(s) });
  const advance = (ms) => { now += ms; vi.advanceTimersByTime(ms); };
  return { feed, written, advance, setNow: (n) => { now = n; } };
}

afterEach(() => vi.useRealTimers());

describe('synced feed', () => {
  it('starts empty and not in control', () => {
    const { feed } = setup();
    expect(feed.getSnapshot().events).toEqual([]);
    expect(feed.getSnapshot().status.canControl).toBe(false);
  });
  it('follows the room clock: every client given the same state shows the same ball', () => {
    const a = setup();
    const b = setup();
    for (const t of [a, b]) t.feed.setReplay({ position: 1, speed: 1, playing: true, at: 10_000 });
    expect(a.feed.getSnapshot().events).toHaveLength(1);
    a.advance(BALL_MS_AT_1X);
    b.advance(BALL_MS_AT_1X);
    expect(a.feed.getSnapshot().events.map((e) => e.seq)).toEqual(b.feed.getSnapshot().events.map((e) => e.seq));
    expect(a.feed.getSnapshot().events).toHaveLength(2);
    vi.useRealTimers();
  });
  it('a late joiner lands on the current ball straight away', () => {
    const { feed, setNow } = setup();
    setNow(10_000 + BALL_MS_AT_1X * 1.5);
    feed.setReplay({ position: 1, speed: 1, playing: true, at: 10_000 });
    expect(feed.getSnapshot().events).toHaveLength(2);
    vi.useRealTimers();
  });
  it('only the host controls write; others are ignored', () => {
    const { feed, written } = setup();
    feed.play();
    expect(written).toHaveLength(0);
    feed.setCanControl(true);
    feed.play();
    expect(written[0]).toMatchObject({ playing: true, position: 1 });
    feed.setReplay(written[0]);
    feed.setSpeed(10);
    expect(written[1]).toMatchObject({ speed: 10, playing: true });
    vi.useRealTimers();
  });
  it('reports when an event was shown, for shared timing', () => {
    const { feed } = setup();
    feed.setReplay({ position: 1, speed: 1, playing: true, at: 10_000 });
    expect(feed.emittedAt(2)).toBe(10_000 + BALL_MS_AT_1X);
    vi.useRealTimers();
  });
  it('keeps the snapshot stable when nothing changes', () => {
    const { feed } = setup();
    feed.setReplay({ position: 1, speed: 1, playing: false, at: 10_000 });
    const s = feed.getSnapshot();
    expect(feed.getSnapshot()).toBe(s);
    vi.useRealTimers();
  });
});
