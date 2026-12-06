# Match data

| File | What it is |
|---|---|
| `ipl-1529276.json` | Indian Premier League 2026, match 33: Chennai Super Kings v Mumbai Indians, Wankhede Stadium, Mumbai, 23 April 2026. Ball-by-ball data, unmodified, in Cricsheet JSON format (version 1.3.0). |
| `ipl-1529276-head-to-head.json` | Derived: how many times each bowler in that match had dismissed each batter in it, across the 1,201 IPL matches in the Cricsheet archive played before it. Used by the "bowler who has dismissed this batter before" matchup trigger. |
| `ipl-overs.json` | Derived: a histogram of runs off the bat in the last k legal balls (k = 1 to 6) of 47,028 full overs from all 1,243 IPL matches in the Cricsheet archive. Used to price Challenge claims (share of real overs that reached N runs, or stayed below N). About 1 KB. |
| `ipl-toss.json` | Derived: how many of the 1,243 IPL matches' toss winners chose to bat and how many to field. Used to price Toss Call. |
| `ipl-milestones.json` | Derived (`scripts/build-phase5-data.mjs`): how often a batter on each score from 0 to 49 went on to 50, how often a partnership on each total from 0 to 49 reached 50 before a wicket, and a histogram of runs added in the 3 overs after overs 6, 9 and 12, by wickets down. Used to price Milestone Call. |
| `ipl-next-over.json` | Derived: for the same 47,028 full overs, how many conceded each total number of runs, how many had a wicket, and how many had a four or six off the bat. Used to price Next Over Call. About 0.5 KB. |

## Source and licence

The data comes from [Cricsheet](https://cricsheet.org), downloaded from https://cricsheet.org/downloads/ipl_json.zip. Cricsheet data is made available under the [Open Data Commons Attribution License (ODC-By 1.0)](https://opendatacommons.org/licenses/by/1-0/). The app credits Cricsheet in the Match Room.

The full Cricsheet archive is never committed or bundled (`*.zip` is git-ignored). Only the files above ship.
