// The guided tour: short coach marks that walk through the features in order. Each step names
// the stage to jump to when it opens. A new feature (DRS Call, Captain's Call) adds a step here.
export const TOUR = [
  { id: 'toss', stage: 'prematch', title: 'Toss Call', text: 'Call who wins the toss and what the winner chooses. A right call pays 10 divided by its real chance, worked out from 1,243 IPL tosses.' },
  { id: 'star', stage: null, title: 'Star Picks', text: 'Pick a captain (2x) and a vice-captain (1.5x). They score from the real match, ball by ball. Choose now, or press Next and we will pick for you.', fill: true },
  { id: 'nextover', stage: 'powerplay', title: 'Next Over Call', text: 'An over just ended, so a 30-second window opened for the next one. Call its runs, a wicket and a boundary, then lock your calls.' },
  { id: 'milestone', stage: 'middle', title: 'Milestone Call', text: 'In the middle overs the calls change: yes or no questions made from the live match, such as a batter reaching 50. Each settles the moment it is decided.' },
  { id: 'playover', stage: 'matchup', title: 'Play the over', text: 'A big bowler-batter contest appeared under Moments. Tap Play the over to duel it against the AI, or press Next to carry on.' },
  { id: 'review', stage: 'review', title: 'A review moment', text: 'This match file has no DRS reviews, so we stopped at a wicket, the kind of moment a review would be asked for. DRS Call will appear here when it is built.' },
  { id: 'death', stage: 'death', title: 'Death overs', text: 'Back to Next Over Call for the last overs. Captain’s Call will join here in a later phase.' },
  { id: 'breakdown', stage: 'result', title: 'Your score breakdown', text: 'The match is over. Every point you earned is listed below by feature, all from one points ledger. Points only.', last: true },
];

/** What Star Picks and Toss Call get if you let the tour pick for you. */
export const TOUR_DEFAULTS = {
  toss: { winner: 'Mumbai Indians', decision: 'field' },
  star: { captain: 'SV Samson', vice: 'Q de Kock' },
};
