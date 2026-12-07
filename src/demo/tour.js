// The guided tour: short coach marks that walk through the features in order. Each step names
// the stage to jump to when it opens. A new feature (DRS Call, Captain's Call) adds a step here.
export const TOUR = [
  { id: 'toss', stage: 'prematch', title: 'Toss Call', text: 'Call the toss winner and their choice. Rarer calls pay more.' },
  { id: 'star', stage: null, title: 'Star Picks', text: 'Pick a captain (2x) and vice-captain (1.5x), or press Next and we pick.', fill: true },
  { id: 'nextover', stage: 'powerplay', title: 'Next Over Call', text: 'An over ended. Call the next one, then lock your calls.' },
  { id: 'milestone', stage: 'middle', title: 'Milestone Call', text: 'Middle overs bring yes or no calls, like a batter reaching 50.' },
  { id: 'playover', stage: 'matchup', title: 'Play the over', text: 'A big contest appeared. Tap Play the over to duel the AI.' },
  { id: 'room', stage: 'matchup', tab: 'room', title: 'Your demo room', text: 'Four simulated fans chat and score on the board. One sends you a Challenge.' },
  { id: 'catchup', stage: null, action: 'joinlate', title: 'Join late', text: 'Arrive at over 12 and catch up on what you missed as a short story.' },
  { id: 'drs', stage: 'review', title: 'DRS Call', text: 'A simulated review paused the replay. Call it before the lock.' },
  { id: 'captain', stage: 'death', title: 'Captain’s Call', text: 'Death overs: pick the bowler and call the over, then lock both.' },
  { id: 'breakdown', stage: 'result', title: 'Your score breakdown', text: 'Match over. Your points by feature are on the Calls page.', tab: 'calls', last: true },
];

/** What Star Picks and Toss Call get if you let the tour pick for you. */
export const TOUR_DEFAULTS = {
  toss: { winner: 'Mumbai Indians', decision: 'field' },
  star: { captain: 'SV Samson', vice: 'Q de Kock' },
};
