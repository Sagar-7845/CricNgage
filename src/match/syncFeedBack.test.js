import { describe, expect, it } from 'vitest';
import match from '../data/ipl-1529276.json';
import { parseCricsheet } from './cricsheet.js';
import { createSyncedFeed } from './syncFeed.js';

describe('the shared room replay', () => {
  it('never steps back a ball when the server time of a write turns out later than estimated', () => {
    let now = 100000;
    const feed = createSyncedFeed(parseCricsheet(match), { serverNow: () => now, write: () => {}, timers: { setTimeout: () => 1, clearTimeout: () => {} } });
    const replay = { position: 1, speed: 1, playing: true, at: 100000 };
    feed.setReplay(replay);
    now += 40001; // just past the next ball
    feed.setReplay(replay);
    const shown = feed.getSnapshot().events.length;
    expect(shown).toBeGreaterThan(1);
    feed.setReplay({ ...replay, at: replay.at + 500 }); // the confirmed time is half a second later
    expect(feed.getSnapshot().events).toHaveLength(shown);
  });

  it('writes nothing when a control changes nothing, so the room is never rewound', () => {
    let now = 100000;
    const written = [];
    const feed = createSyncedFeed(parseCricsheet(match), { serverNow: () => now, write: (s) => written.push(s), timers: { setTimeout: () => 1, clearTimeout: () => {} } });
    feed.setCanControl(true);
    feed.setReplay({ position: 1, speed: 1, playing: true, at: 100000 });
    now += 90000; // two balls on, with nothing new saved
    feed.setSpeed(1); // the app asks for 1x whenever a call window opens
    feed.play();
    expect(written).toEqual([]);
    feed.setSpeed(30);
    expect(written).toEqual([{ position: 3, speed: 30, playing: true, at: now }]);
  });
});
