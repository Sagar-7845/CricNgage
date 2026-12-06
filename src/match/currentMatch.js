// The match the Match Room follows. Today: a replay of a real IPL match from Cricsheet.
// To follow a live match, return a live MatchFeed (see feed.js) from here instead.
import matchJson from '../data/ipl-1529276.json';
import history from '../data/ipl-1529276-head-to-head.json';
import overHistogram from '../data/ipl-overs.json';
import overOutcomes from '../data/ipl-context-odds.json'; // context-aware Next Over Call odds (see scripts/build-context-odds.mjs)
import milestoneData from '../data/ipl-milestones.json';
import tossData from '../data/ipl-toss.json';
import captainModel from '../data/captain-model.json';
import reviewData from '../data/ipl-reviews.json';
import simulatedReviews from '../data/simulated-reviews.json';
import { parseCricsheet } from './cricsheet.js';
import { createReplayFeed } from './feed.js';
import { createSyncedFeed } from './syncFeed.js';

/** Phase 5b data: the Captain's Call model, DRS Call pricing and the Demo Tour's simulated review overlay. */
export { captainModel, reviewData, simulatedReviews };

/** The Demo Tour's feed: the same match and engine, plus jumping (seek) and a 60x speed. */
export function createDemoFeed() {
  return createReplayFeed(parseCricsheet(matchJson), { history, overHistogram, overOutcomes, milestoneData, tossData, seekable: true, speeds: [1, 10, 30, 60] });
}

export function createCurrentFeed() {
  return createReplayFeed(parseCricsheet(matchJson), { history, overHistogram, overOutcomes, milestoneData, tossData });
}

/** The same match as a room feed: it follows the room's shared replay clock instead of its own. */
export function createRoomFeed({ serverNow, write }) {
  return createSyncedFeed(parseCricsheet(matchJson), { serverNow, write, history, overHistogram, overOutcomes, milestoneData, tossData });
}
