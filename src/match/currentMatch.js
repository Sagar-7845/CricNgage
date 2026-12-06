// The match the Match Room follows. Today: a replay of a real IPL match from Cricsheet.
// To follow a live match, return a live MatchFeed (see feed.js) from here instead.
import matchJson from '../data/ipl-1529276.json';
import history from '../data/ipl-1529276-head-to-head.json';
import overHistogram from '../data/ipl-overs.json';
import overOutcomes from '../data/ipl-next-over.json';
import milestoneData from '../data/ipl-milestones.json';
import tossData from '../data/ipl-toss.json';
import { parseCricsheet } from './cricsheet.js';
import { createReplayFeed } from './feed.js';
import { createSyncedFeed } from './syncFeed.js';

export function createCurrentFeed() {
  return createReplayFeed(parseCricsheet(matchJson), { history, overHistogram, overOutcomes, milestoneData, tossData });
}

/** The same match as a room feed: it follows the room's shared replay clock instead of its own. */
export function createRoomFeed({ serverNow, write }) {
  return createSyncedFeed(parseCricsheet(matchJson), { serverNow, write, history, overHistogram, overOutcomes, milestoneData, tossData });
}
