// The guided tour: short coach marks that walk through the features in order. Each step names
// the stage to jump to when it opens. A new feature (DRS Call, Captain's Call) adds a step here.
export const TOUR = [
  { id: 'toss', stage: 'prematch', title: 'Toss Call', text: 'Call who wins the toss and what the winner chooses. A right call pays 10 divided by its real chance, worked out from 1,243 IPL tosses.' },
  { id: 'star', stage: null, title: 'Star Picks', text: 'Pick a captain (2x) and a vice-captain (1.5x). They score from the real match, ball by ball. Choose now, or press Next and we will pick for you.', fill: true },
  { id: 'nextover', stage: 'powerplay', title: 'Next Over Call', text: 'An over just ended, so a 30-second window opened for the next one. Call its runs, a wicket and a boundary, then lock your calls.' },
  { id: 'milestone', stage: 'middle', title: 'Milestone Call', text: 'In the middle overs the calls change: yes or no questions made from the live match, such as a batter reaching 50. Each settles the moment it is decided.' },
  { id: 'playover', stage: 'matchup', title: 'Play the over', text: 'A big bowler-batter contest appeared under Moments. Tap Play the over to duel it against the AI, or press Next to carry on.' },
  { id: 'room', stage: 'matchup', tab: 'chat', title: 'Your demo room', text: 'You are watching with four simulated fans, two per team. They chat about real moments, and their calls and points land on the Leaderboard tab with team totals. In the middle overs one of them sends you a Challenge: open the Match tab to answer it. In Live Match, friends join through a shared link.' },
  { id: 'drs', stage: 'review', title: 'DRS Call', text: 'A review started and the replay paused. This match file has no real reviews, so this one is simulated and tagged as such, and it always agrees with what really happened on the ball. Call "Decision stands" or "Overturned" before the 20 seconds end: the heartbeat speeds up, and points fall from full to half as the lock nears.' },
  { id: 'captain', stage: 'death', title: 'Captain’s Call', text: 'In the death overs, fans of the bowling side see one Death over sheet: pick who bowls the next over (Captain’s Call) and make your Next Over Call with the death-over bands, then lock both at once. A model trained on past IPL matches judges your captain choice against the real captain’s. Fans of the batting side get Next Over Call only.' },
  { id: 'breakdown', stage: 'result', title: 'Your score breakdown', text: 'The match is over. Every point you earned is listed below by feature, all from one points ledger. Points only.', last: true },
];

/** What Star Picks and Toss Call get if you let the tour pick for you. */
export const TOUR_DEFAULTS = {
  toss: { winner: 'Mumbai Indians', decision: 'field' },
  star: { captain: 'SV Samson', vice: 'Q de Kock' },
};
