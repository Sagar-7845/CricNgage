// The words for the two kinds of points, in one place, so every screen says the same thing.
//
// Rank points: the guest's or account's total on the server's points ledger, from every room.
//   Only Next Over Call and Milestone Call reach it, and only in a room while a server is set
//   (rooms/serverCalls.js SERVER_FEATURES). The rank (profile/rank.js) uses these alone.
// This match: the points ledger on this device for the match on screen (points/useLedger.js).
//   Every feature counts here: Toss Call, Star Picks, Captain's Call, DRS Call, Play the over,
//   Challenge, and the room calls too. It never counts towards the rank.

export const RANK_POINTS_LABEL = 'Rank points (from room calls)';
export const RANK_POINTS_SHORT = 'rank pts';
export const RANK_RULE = 'Your rank only counts Next Over Call and Milestone Call that the server scores in rooms. Other points count for this match only.';
export const MATCH_POINTS_LABEL = 'This match, this device';
export const MATCH_POINTS_SHORT = 'This match';
