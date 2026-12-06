# Match data

| File | What it is |
|---|---|
| `ipl-1529276.json` | Indian Premier League 2026, match 33: Chennai Super Kings v Mumbai Indians, Wankhede Stadium, Mumbai, 23 April 2026. Ball-by-ball data, unmodified, in Cricsheet JSON format (version 1.3.0). |
| `ipl-1529276-head-to-head.json` | Derived: how many times each bowler in that match had dismissed each batter in it, across the 1,201 IPL matches in the Cricsheet archive played before it. Used by the "bowler who has dismissed this batter before" matchup trigger. |
| `ipl-overs.json` | Derived: a histogram of runs off the bat in the last k legal balls (k = 1 to 6) of 47,028 full overs from all 1,243 IPL matches in the Cricsheet archive. Used to price Challenge claims (share of real overs that reached N runs, or stayed below N). About 1 KB. |
| `ipl-toss.json` | Derived: how many of the 1,243 IPL matches' toss winners chose to bat and how many to field. Used to price Toss Call. |
| `ipl-milestones.json` | Derived (`scripts/build-phase5-data.mjs`): how often a batter on each score from 0 to 49 went on to 50, how often a partnership on each total from 0 to 49 reached 50 before a wicket, and a histogram of runs added in the 3 overs after overs 6, 9 and 12, by wickets down. Used to price Milestone Call. |
| `ipl-reviews.json` | Derived (`scripts/build-reviews-data.mjs`): how many of the 990 DRS reviews in the archive left the on-field call standing (697) and how many overturned it (293). Used to price DRS Call. |
| `captain-model.json` | Derived (`scripts/train_captain.py`, pandas and scikit-learn): a logistic regression for the chasing side's win probability (runs needed, balls left, wickets in hand) and shrunk expected runs per death over for 406 bowlers. Used to judge Captain's Call. About 27 KB. |
| `simulated-reviews.json` | Not derived: the Demo Tour's overlay of 4 simulated reviews, pinned to real balls of this match and always agreeing with them. Never changes the log. |
| `ipl-next-over.json` | Derived: for the same 47,028 full overs, how many conceded each total number of runs, how many had a wicket, and how many had a four or six off the bat. Used to price Next Over Call. About 0.5 KB. |
| `ipl-context-odds.json` | Derived (`scripts/build-context-odds.mjs`): the same over counts split into 18 buckets by phase, wickets fallen and innings, with a fallback to a wider bucket below 200 overs. Used to price Next Over Call. About 4 KB. |

## Source and licence

The data comes from [Cricsheet](https://cricsheet.org), downloaded from https://cricsheet.org/downloads/ipl_json.zip. Cricsheet data is made available under the [Open Data Commons Attribution License (ODC-By 1.0)](https://opendatacommons.org/licenses/by/1-0/). The app credits Cricsheet in the Match Room.

The full Cricsheet archive is never committed or bundled (`*.zip` is git-ignored). Only the files above ship.
