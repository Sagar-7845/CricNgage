# CricNgage

A companion web app for friends watching a live cricket match together. It is built as a React + Vite single-page app.

## Status

- **Phase 7 (done): offline and low-network support.** An installable PWA that works offline after one visit, an update prompt, connection banners, a room outbox, a delayed-score badge and a Low-data mode. See "Phase 7".
- **Phase 7b (done): Catch-up Moments.** Joining late or returning after more than 2 minutes offers "You missed N moments. Catch up in about M seconds?"; a vertical story player (full screen on phones, a centred frame on desktop) replays the 8 to 12 biggest moments as animated cards with AI captions (a Python function on Vercel, Gemini, with prewritten fallbacks); a Moments page lists them all; the Demo Tour has a "Join late" button and a tour step. See "Phase 7b".
- **Phase 6c (done): polish, broadcast moments, crowd and momentum.** An overlay manager shows one overlay at a time (DRS, death-over sheet, call sheets, broadcast banner, verdict, coach mark, in that order); confetti is brief and sits behind the page; six, four, wicket, fifty and hundred get a full-width broadcast banner; optional living crowd sound that follows match tension; a win-probability momentum ribbon in the second innings; the countdown ring turns red in its last 5 seconds, a "Locked" stamp, counting-up totals, friendly empty states; a pinned chat input on phones; a 1080 by 1350 share card on the final standings. No game logic, scoring or data changed. See "Phase 6c".
- **Phase 6b (done): cinematic matchday redesign (Floodlit Rivalry v2).** A stadium backdrop (towers switch on at the start, six and wicket effects, review dims it), a drone-shot intro, a broadcast scoreboard with a pinned score bug, player and fan avatars, win and loss celebrations, a leaderboard with a tug-of-war bar and rank arrows, Radix sheets and tooltips, framer-motion page transitions, optional crowd sound and a Reduce effects switch. No game logic, scoring or data changed. See "Floodlit Rivalry v2".
- **Phase 6a (done): Floodlit Rivalry theme, pages, responsive layout.** The UI is themed by the two teams (and your team as the accent), split into Match centre, Play, Calls and Room pages with a bottom tab bar or a left rail, a three-column layout from 1200 px, a slim demo bar with a Timeline drawer, a landing screen and shorter copy. No game logic, scoring or data changed. See "Design system: Floodlit Rivalry".
- **Phase 5c (done): context-aware odds, death-over sheet, demo room.** Next Over Call odds depend on the phase, wickets fallen and innings; the death overs have their own four run bands; bowling-side fans get Captain's Call and Next Over Call together in one "Death over" sheet; the Demo Tour now runs inside a simulated room with four bot fans. See "Phase 5c".
- **Phase 5b (done): DRS Call, Captain's Call, real-time locking.** Reviews pause the replay and open a 20-second DRS Call with a heartbeat, a third-umpire reveal and time-decayed points; the Demo Tour adds 4 simulated reviews from a separate overlay. Fans of the bowling side get Captain's Call in overs 16 to 20, judged by a model trained on past IPL matches. In rooms the review lock is enforced by the database rules. See "Phase 5b" and "Going live".
- **Phase 5a.1 (done): points ledger, Live and Demo modes.** One points ledger (`points/ledger.js`) is the only source of truth for points: totals, the room leaderboard and the per-feature breakdown are all derived from it. The home screen offers **Live Match** (the existing experience, with rooms) and **Demo Tour** (solo, for reviewers, with a stage bar, a timeline scrubber and a guided tour).
- **Phase 5a (done): toss, Star Picks, phase-based calls.** A pre-match screen (Toss Call, Star Picks), a Powerplay / Middle overs / Death overs label, and call scheduling by phase: Next Over Call in overs 2 to 6 and 16 to 20, Milestone Call before overs 7, 10 and 13. Points go to the room leaderboard with a breakdown by feature.
- **Phase 1 (done): Matchup Duel.** A solo six-ball hand cricket duel against an AI opponent that learns your picks.
- **Phase 4 (done): rooms, leaderboard and chat.** Multiplayer rooms on Firebase Realtime Database (no backend, no login): a host-controlled shared replay, members by team with presence, a room leaderboard, two-player Challenge with secret picks, shared Next Over Call, and room chat. Solo mode is unchanged and needs no Firebase.
- **Phase 3b.1 (done): Next Over Call as a modal flow.** The call window is a bottom sheet with a countdown ring, a "Calls locked" chip while the over is in play, a verdict pop-up, and a collapsible Calls log. Reusable pieces live in `components/call/`.
- **Phase 3b (done): Next Over Call.** At the end of each over a 30-second window opens to call the next over's runs band, a wicket and a boundary; priced from real over data; points only.
- **Phase 3a.1 (done): Play the over.** Matchup moments launch a one-over duel whose role follows the team you back; optional Challenge claims priced from real over data. The two-innings duel is now the Friendly duel.
- **Phase 3a (done): Match Room.** Replays a real IPL match (Cricsheet) as a live feed, with a live scoreboard, replay controls, a ball-by-ball ticker, and moments (matchup, quiet spell, innings break) that launch duels.
- **Phase 1.6 (done): unexploitable AI batting.** Safe/exploit blended batting, an adaptation predictor and a three-in-a-row limit.
- **Phase 1.5 (done): ensemble AI.** Six predictors weighted by recent accuracy, separate bat and bowl memories persisted in localStorage, an "AI brain" panel and a memory reset in Settings.
- Later phases (not started) will add multiplayer and more watch-along features. Do not build them unless asked.
- The app opens on the Match Room (after you pick the team you back). The Friendly duel (two innings vs the AI) is reached from the Friendly duel panel and from quiet-spell and innings-break moments; matchup moments launch Play the over.

## Commands

```bash
npm install      # install dependencies
npm run dev      # dev server (http://localhost:5173)
npm test         # run unit tests once (Vitest)
npm run build    # production build into dist/
```

## Project layout

```
index.html                 Google Fonts links, app mount point
src/
  main.jsx                 React entry
  App.jsx                  app root: solo, or a room (/room/CODE); rooms need Firebase config
  game/                    pure logic: no React and no DOM. Everything here is unit tested.
    duel.js                hand cricket rules: balls, innings, target, result, toss
    predictors.js          the six predictors, each returning a distribution over 1..6
    ai.js                  the ensemble: weighting, decisions (decide), learning (learn), model sanitising
    memoryStore.js         load/save/clear the AI memory in localStorage (storage is injectable)
    flow.js                duel state machine (ready -> countdown -> reveal) as a pure reducer
    *.test.js              Vitest tests
  match/                   pure match logic for the companion (also unit tested)
    cricsheet.js           Cricsheet JSON -> match info + ordered, frozen event log
    feed.js                MatchFeed interface + createReplayFeed (play, pause, 1x/10x/30x)
    currentMatch.js        which feed the app follows: swap in a live MatchFeed here
    stats.js               scoreboard, player figures, contest summaries from the log
    triggers.js            matchup / quiet / innings-break moments, incremental engine
    over.js                Play the over: role from your team, real-over window, settlement
    challenge.js           claims, points from real over data, negotiation, AI responder
    overCall.js            Next Over Call: probabilities, points, window reducer, settlement, display helpers
    phases.js              Powerplay / Middle / Death overs and which call opens before each over
    toss.js                Toss Call: pricing and settlement against the real toss
    starPicks.js           Star Picks: ball-by-ball scoring, captain 2x, vice-captain 1.5x, big-moment cards
    milestones.js          Milestone Call: generated yes or no calls, settlement, window reducer
    drs.js                 DRS Call: real and simulated reviews, pricing with time decay, settlement, window reducer, heartbeat timing
    captain.js             Captain's Call: bowler eligibility, model scoring, window reducer, verdict
    prematch.js            remembers your Toss Call and Star Picks; the 2 minute room window
    preferences.js         remembered team + challenge points (localStorage), team codes
    syncFeed.js            MatchFeed that follows the room's shared replay clock
  points/                  the points ledger: ledger.js (pure, tested) and useLedger.js (React glue)
  demo/                    Demo Tour: stages.js, tour.js (coach-mark steps), bots.js (the four bot fans) and useDemoRoom.js (the local simulated room)
  data/                    Cricsheet match file + derived head-to-head (see data/README.md)
  rooms/                   multiplayer (Firebase Realtime Database); pure rules plus a thin adapter
    firebase.js            the ONLY place Firebase is initialised (reads VITE_FIREBASE_*); null if unset
    roomApi.js             every database read and write for a room
    useRoom.js             React hook for one room: subscriptions, host hand-over, chat, awards
    syncReplay.js          shared replay clock: position from { position, speed, playing, at }
    members.js scores.js chat.js roomChallenge.js code.js identity.js preferences.js   pure, tested
  fx/                      effects store (reduce, sound) and Web Audio sounds
  theme/                   rivalry.js (theme from the teams), useRivalryTheme.js, theme.test.js (WCAG AA)
  components/stadium|avatars|celebrate|intro|ui   backdrop, avatars, celebrations, intro, Radix wrappers (6b)
  layout/                  AppShell.jsx, useBreakpoint.js, usePage.js (hash routes)
  hooks/useMatchFeed.js    subscribe React to a MatchFeed
  hooks/useReviews.js      DRS Call glue: pause, held-back ball, room locking, hidden calls, "Review taken!"
  MatchApp.jsx             the match companion (solo, or a room via the `session` prop)
  components/              UI only. Components read game state and dispatch actions; they hold no rules.
    room/                  Match Room, contest setup, comparison, live strip, Next Over Call, Milestone Call
    prematch/              pre-match screen (Toss Call, Star Picks) and the live Star Picks strip
    call/                  reusable call UI: CallSheet, CallVerdict, CallChip, Heartbeat
    rooms/                 room UI: entry, room card, chat, leaderboard, challenge sheet, room duel
    pages/                 Match centre, Play, Calls, Room pages, side panel, key events
  styles/
    theme.css              THE single source of colours, fonts, spacing and motion tokens (Floodlit Rivalry)
    shell.css              the app frame, pages, demo bar and landing screen (tokens only)
    app.css                component styles. Uses theme variables only.
```

### Rules for code

- Game rules and AI belong in `src/game/` as plain functions with injectable randomness (`rng` parameter) so they are deterministic in tests. Never put rules in components.
- State objects are immutable: functions return new objects.
- Add or update tests in `src/game/*.test.js` with any logic change. Run `npm test` before committing.

## Phase 1 rules: Matchup Duel

- Batter and bowler each pick 1 to 6 on a 3-second countdown. Same number means **out**; otherwise the batter scores their number.
- One innings is 6 balls or 1 wicket. Then roles swap and the second batter chases `first innings + 1`. The chase ends as soon as the target is reached.
- If the player does not pick before the countdown ends, a random pick is made for them. Timed-out picks are not fed to the AI model and do not count toward its read accuracy.
- Input: six large buttons in a 3 x 2 grid, each with a finger-count hand icon (SVG) and the digit. Keys `1` to `6` also work. In hand cricket a raised thumb alone means 6.
- The AI's read and confidence are shown after each ball; the result screen shows how often it guessed right.

## Match Room (phase 3a)

- **Feed**: the UI depends only on the `MatchFeed` interface in `match/feed.js` (`info`, `getSnapshot()` giving `{ events, status }`, `subscribe()`, optional `history`). Events are append-only and frozen. The replay emits one ball every 40 s at 1x (10x, 30x also); innings and match markers arrive with the ball before them. Super overs are ignored.
- **Labelling**: replays must always be clearly labelled "Replay of a real match". Credit Cricsheet (ODC-By) wherever its data is shown.
- **Moments** (`match/triggers.js`), computed only from balls already bowled so they work on a live feed:
  - matchup: at the first ball of a bowler-batter spell, if the leading wicket-taker so far (at least 1 wicket) bowls to the top scorer so far (at least 15 runs), or the bowler has dismissed that batter before (earlier in the log, or in prior IPL matches from the head-to-head file). Once per pairing per innings.
  - quiet: last 12 legal balls under 10 runs and no wicket; at most once per 12 legal balls.
  - innings break: end of the first innings.
- **Play the over** (matchup moments): on first visit the user picks which of the two teams they back (remembered; changeable). Their role follows reality: team bowling means they bowl as the real bowler, team batting means they bat as the real batter. The duel (`createMatch` format `'over'`) is a single innings of `moment.ballsRemaining` balls (1 to 6, what is left of the real over), no swap and no chase; the AI plays the other side.
  - Benchmark: the real batter's runs off bat against that bowler in the rest of that over. Bowler wins with a wicket or by conceding fewer runs; batter wins by scoring more without getting out; equal is Level.
  - If the user finishes first, the screen says "Waiting for the real over" with the live balls ticking in (and the replay controls), then reveals the verdict side by side.
- **Challenge** (optional, before the first ball): the opener (the user, in their real role) makes a claim with a stepper: batter "I'll score at least N this over" (target), bowler "You won't score N or more" (limit). The other player (AI in solo, a friend passing the phone) accepts or makes ONE counter, which the opener accepts or declines. The agreed claim decides the winner; the real over is shown alongside. Winner earns `10 / share` points, share being the proportion of real overs (`data/ipl-overs.json`, last k legal balls of full IPL overs) that reached N (target) or stayed below N (limit); shown on the claim card before accepting. The AI accepts if the claimant's share is 60% or less, otherwise counters with a harder claim aiming near a 45% share. Points are remembered.
- **Next Over Call** (`match/overCall.js`, `components/room/NextOverCall.jsx`): when the 6th legal ball of an over arrives (and the innings is not ending), a bottom-sheet pop-up opens for the next over with a 30-second countdown ring and three compact rows: runs (0 to 5, 6 to 9, 10 or more, extras included), wicket yes or no, boundary yes or no (a four or six off the bat). Each option shows its probability and the points it would pay; each call is optional and changeable (tap again to clear) until it locks. **Lock my calls** locks and closes; the countdown reaching 0 auto-locks; no calls closes quietly. Opening the window drops the replay to 1x and disables 10x/30x until it closes. While the over is in play a small **Calls locked** chip on the scoreboard expands to list the calls. When the over finishes (six legal balls or the innings ending) a verdict pop-up lists each call won or lost with points and the over's total (a brief floodlight flash for any win, muted red when all are lost); it dismisses after 4 seconds or on tap. Recent calls and the session points total live in the collapsible **Calls** section at the bottom of the Match Room, in memory only. Probabilities come from `data/ipl-next-over.json` (all 47,028 full IPL overs); a right call earns `round(10 / probability)` points. No window or verdict opens during any duel (Play the over or Friendly duel); a small prompt says so instead. Points only: no money, prizes or rewards. Always say "call", never "bet", in the UI.
- **Reusable call components** (`components/call/`): `CallSheet` (bottom-sheet dialog with countdown ring, title, content and one primary action; `useCountdown`, `CountdownRing`), `CallVerdict` (generic won/lost rows with a total; shown in the top layer so it sits above an open sheet), `CallChip` (expandable locked-calls chip). Future features (DRS Call, Captain's Call) should build on these and feed them rows; `verdictView` and `callSummary` in `overCall.js` show the shape.
- **Team colours**: tokens `--c-team-*` in `theme.css`, used only as small dots and thin edges beside a team name. No logos. Teams without a token fall back to chalk grey.
- The replay keeps running while you are in a duel; a live strip shows the score on other screens.

## Rooms (phase 4)

- **Config**: `.env` (git-ignored; copy `.env.example`) holds `VITE_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_DATABASE_URL`, `_PROJECT_ID`, `_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID`. Firebase Realtime Database only: no Analytics, no measurementId, no auth. If any is missing, `roomsConfigured` is false: the app shows "Rooms unavailable" and solo mode works as before. `vercel.json` rewrites every path to `index.html` so `/room/CODE` deep links work. `database.rules.json` is the suggested ruleset (shape checks, chat index); the project has no login, so rooms are open to anyone with the code.
- **Identity**: no login. A nickname (max 20), the team you back, and a random id in localStorage (`cricngage.player`). The last room and team are remembered (`cricngage.room`) so a refresh rejoins.
- **Rooms**: a host creates a room (6-character code from an unambiguous alphabet, `/room/CODE` share link, copy and WhatsApp buttons); others join by code or link. Data under `rooms/{CODE}`: `meta`, `replay`, `members`, `presence`, `scores`, `chat`, `calls`, `challenges`. Presence is a node removed by `onDisconnect`. If the host is gone (presence lost) the earliest-joined online member claims host after 4 seconds (`members.js`, a transaction on `meta/hostId`).
- **Shared replay**: the room stores `{ position, speed, playing, at }` (`at` is a server timestamp). Every client computes the same ball from it (`rooms/syncReplay.js`, `match/syncFeed.js`), so everyone sees the same ball at the same moment, joiners included. Only the host's controls write; others see "The host controls the replay". The Next Over Call window opens at the shared moment the over ended, so every phone has the same sheet and countdown, and the host slows the replay to 1x.
- **Leaderboard**: every award is its own entry `scores/{id}/{source}-{ref}-{id}` (so writes never collide and repeating one changes nothing), summed in `scores.js`. Sources: Play the over (win 10, level 3), Challenge (the claim's points to the winner), Next Over Call (`call`). Ranks are tie-aware; team totals sum their members. Live until the match ends, then a "Final standings" sheet and tab title.
- **Two-player Challenge** (`roomChallenge.js`): the opener sends a claim, in their real role, to one online player backing the other team. They accept, counter once, or decline; the opener accepts or declines the counter. The agreed duel is one innings of the real over's remaining balls (`createMatch` format `over`), each player on their own phone. Picks are committed as a hash of pick plus a random salt, and revealed only after both have committed, so nobody sees the other's number early. A reveal that does not match its commit is ignored. If the other player goes offline for 6 seconds (or never picks and you tap the button), this phone plays the AI's picks for them (`takeoverPick`, flagged `ai`). A phone counts a pick only after the reveal checks out; picks have 10 seconds, then a random number is committed.
- **Next Over Call in rooms**: locked calls are written to `calls/{innings-over}/{id}`; the verdict pop-up shows how many in the room got each call right (`tallyCalls`).
- **Chat** (`chat.js`): up to 300 characters, a simple whole-word bad-word filter (masks with asterisks), one message per second per player, latest 100 messages in time order. Each message shows nickname, a small team accent and the over.ball when it was sent (for example 14.3). Six reactions send instantly. The host posts small system cards for wickets, sixes and reviews (reviews come from Cricsheet's `review` field when a match has them; the bundled match has none), and any phone posts a card for a room game result. Cards have fixed keys, so duplicates overwrite themselves. The Chat tab shows an unread count; the list auto-scrolls unless you have scrolled up, with a "new messages" pill; a top-3 strip sits above it.
- **Navigation**: in a room the pages are Match, Play, Calls and Room (chat, leaderboard, members); see the design system. Call sheets, verdicts and challenge sheets appear over any tab. Duels and results are full screens without the bar. No call sheet or verdict opens during a duel.
- **Emoji exception**: the six chat reactions are emoji on request. Nothing else in the UI uses emoji.
- **Testing**: pure room logic (codes, members and host, shared clock, scores, chat limits, challenge reveal, takeover) is unit tested. The database adapter is exercised by hand with two browser windows. Do not leave a dev server running while the tests run if they start failing with "reading 'config'": clear `node_modules/.vitest-cache` and re-run.

## Points ledger (phase 5a.1)

- **One source of truth** (`points/ledger.js`): every feature records entries `{ id, playerId, feature, points, ball, reason, at }` and nothing else adds points up. `id` is `feature-ref-playerId`, so recording an award twice changes nothing; a running total (Star Picks) is written again with `replace`. A player's total, the room leaderboard (`leaderboard`, with team totals and tie-aware ranks) and the per-feature breakdown (`breakdownFor`) are all derived from the entries.
- **Features** are listed in `FEATURES` (Toss Call, Star Picks, Next Over Call, Milestone Call, Play the over, Challenge). DRS Call and Captain's Call are already listed as `planned`; add a feature by recording entries under its id.
- **Solo and rooms use the same entries.** Solo keeps them in memory for the visit (`useLedger`). In a room the entries are `scores/{playerId}/{id}` in the database (`{ points, source, label, ball, at }`), read back with `fromRoomScores`; `rooms/scores.js aggregate` is a thin wrapper over `leaderboard`. Features call `record(feature, ref, points, reason, options)` from `MatchApp` and never touch a total.
- **Why Toss Call points were missing**: the toss verdict showed the points but the only running total (the Calls section) added Next Over Call alone, and solo mode had no total at all. Now the "Your points" section (Match Room and the Calls tab) reads the ledger, and tests check that toss points reach the personal total, the leaderboard and the team total.

## Live Match and Demo Tour (phase 5a.1)

- **Home screen** (`components/HomeScreen.jsx`): two choices. **Live Match** is the existing experience in real time (play, pause and the 1x, 10x and 30x speeds; no jumping) and supports rooms. **Demo Tour** is labelled "For reviewers: see every stage in 3 minutes" and runs solo on the same engine and match. A `/room/CODE` link goes straight to Live Match. A Home button on the Match Room goes back.
- **Stages** (`demo/stages.js`, `STAGES`): Pre-match, Powerplay (end of over 1), Middle overs (end of over 6), Death overs (end of over 15), Review moment, Innings break, Result. Each stage is `{ id, label, anchor, features }`; DRS Call and Captain's Call slot in by adding a stage or a feature to a stage, plus a step in `demo/tour.js`. The bundled match has no DRS reviews, so the Review stage stops at the first review if one exists, otherwise at the first wicket, and the tour says so.
- **Timeline** (`DemoBar`): a scrubber over the event log with markers for wickets, reviews and matchup moments (found by running the trigger engine over the whole log), and buttons to the previous and next marker. A position is a count of events, always snapped to where a ball is due.
- **Jumping** (`MatchApp jumpTo`, `feed.seek`, demo feed only): the feed lands on the position, paused. Then every engine is rebuilt from the log: Next Over and Milestone engines reset to re-read the last ball (so whatever is due at that position opens, and nothing opens for skipped overs); calls locked earlier are settled if the log already decides them, otherwise dropped; the trigger engine is rebuilt (so a matchup or the innings break moment fires at its position); Star Picks and the scoreboard are derived from the log so skipped balls count. The demo feed also has a 60x speed.
- **Guided tour** (`demo/tour.js`, `CoachMark`): 8 skippable steps: Toss Call, Star Picks, Next Over Call, Milestone Call, Play the over, a review moment, a death-over call, and the score breakdown. Each step jumps to its stage. If you leave the pre-match with empty calls the tour fills them in so later steps have something to show. The coach mark sits in the top layer; while a call sheet is open it is read-only until the call is locked or closed.

## Phase 5b: DRS Call, Captain's Call, real-time locking

### Simulated reviews (Demo Tour only)
- The shipped match has no DRS reviews. `data/simulated-reviews.json` is a **separate overlay** of 4 simulated reviews, each pinned to a real ball by its `seq` in the event log. It never alters the log and always agrees with what really happened on that ball (`phase5b.test.js` checks every entry against the log). Vocabulary: `outcome` is `stands` (the on-field call is kept) or `overturned`.
  - a (`sim-4`, 0.6, powerplay of the 2nd innings): a real caught-behind wicket (caught by the keeper SV Samson), on-field not out, the bowling side's review is overturned to out.
  - b (`sim-3`, 16.5, death overs): a real wicket, on-field out, the batter's review fails, the decision stands.
  - c (`sim-1`, 2.5, powerplay): a real dot ball, on-field out, the batter's review is overturned to not out.
  - d (`sim-2`, 9.4, middle overs): a real dot ball, on-field not out, the bowling side's review fails, the decision stands.
  - This match has no LBW, so (a) uses a caught-behind.
- Enabled only in Demo Tour (`simulated = Boolean(demo) && switch`), tagged "Simulated review" in the sheet, the third-umpire screen, the verdict and the timeline, with one switch ("Simulated reviews: On/Off") in the Demo bar. **Live Match uses only reviews from the real feed** (`review` in the Cricsheet ball, normalised in `match/drs.js realReview`: a batting side reviews an out call, a bowling side a not-out call; Cricsheet's "struck down" means the call stands and "upheld" means it was overturned).
- The Review stage anchors at the first review (the first simulated one, or the first wicket if the switch is off); the timeline has a marker for each.

### DRS Call (`match/drs.js`, `hooks/useReviews.js`, `components/room/DrsCall.jsx`)
- A review on the newest ball opens the pop-up and pauses the replay (in a room, the host's pause stops the shared clock): "Review pending: [batter] vs [bowler]. On-field call: [Out or Not out]. Reviewed by [team]." Calls: **Decision stands** or **Overturned**, tap again to take back. The reviewed ball is **held back** (`heldReview`, worked out from the log in the same render) so the scoreboard, Star Picks and every call engine cannot give the decision away; it is released when the third umpire shows it.
- **Lock**: 20 seconds after the review starts. The sheet cannot be dismissed early. A heartbeat (SVG pulse) speeds up from 1100 ms to 380 ms between beats (`beatPeriod`); the Vibration API gives a lub-dub where it exists (Android); elsewhere there is the visual pulse plus an optional soft synthesised heartbeat (Web Audio, **muted by default**, a button turns it on). With `prefers-reduced-motion`: no pulse, no vibration, the seconds are shown as text.
- **Points**: 10 divided by the historical share of reviews with that outcome (`data/ipl-reviews.json`, built offline by `scripts/build-reviews-data.mjs` from the archive: 990 reviews, 697 stand, 293 overturned, so a right "Decision stands" pays up to 14 and "Overturned" up to 34), times a decay: full for a call made in the first 5 seconds, falling linearly to 50% at the lock. The time of the latest change counts. Recorded in the ledger as `drs`.
- **Reveal**: scanning lines, then a large OUT or NOT OUT (third-umpire style), then the verdict pop-up with points and, in a room, how many got it right. The host posts a chat card. Wrong or no call: no points.
- **Rooms**: the host writes `reviews/{id}` with `startedAt` as the server timestamp, then `lockAt = startedAt + 20000`. A call is written as a **hash** (`commitFor(choice, salt)`) while the window is open, and the choice and salt are **revealed after the lock**, so calls stay hidden until the reveal; a reveal that does not match its hash is ignored (`tallyReview`). Every phone's countdown follows the server's `startedAt`.
- **Database rules** (`database.rules.json`): `reviews/$rid/calls` writes are rejected once `now > startedAt + 20000` (and when `startedAt` does not exist); `startedAt` must equal the server time; `lockAt` can only be set once and must equal `startedAt + 20000`; reveals are accepted only after the lock. Because Realtime Database rules cascade (a parent `.write: true` cannot be taken back by a child), the old room-wide `.write: true` was replaced by an explicit `.write: true` on each existing child (`meta`, `replay`, `members`, `presence`, `scores`, `chat`, `calls`, `challenges`), plus `taps` and `reviews`. **Adding a new top-level room node now needs its own rule.** The rules have been checked as JSON and the flow exercised against the real database with the open rules; they have not been run in the Firebase emulator.
- **Publish the rules** (Firebase console): 1) open https://console.firebase.google.com and choose your project; 2) Build, then Realtime Database; 3) open the **Rules** tab; 4) select everything in the editor and paste the whole of `database.rules.json`; 5) press **Publish** and confirm; 6) optionally open **Rules Playground**: simulate a `set` at `/rooms/TEST/reviews/r-1-1/calls/someone` with data `{"hash":"x","at":1}`: it must be denied (no `startedAt`); 7) open two browser windows in a room and use "Review taken!" to check a review still opens for both. The same file can be deployed with `firebase deploy --only database` if you use the Firebase CLI. Until you publish, rooms keep working with the old open rules, but the lock is then enforced only by the app.
- **"Review taken!"** (Live Match rooms only, `components/room/ReviewTaken.jsx`): shown under the replay controls while the feed has not reported a review on the newest ball. Taps go to `taps/{ballKey}/{memberId}` (server time). When 2 different members have tapped the same ball within 10 seconds, the host writes `reviews/f-{innings}-{seq}` and the pop-up opens for everyone, with the ball already on the scoreboard (nothing is held). A feed review always wins. **Limit**: a fan review has no on-field call or final decision in this replay (the log only has what finally happened), so after the lock it ends with "The feed did not report a decision for this review. Calls cancelled." and nobody scores. A live feed supplies the decision (see Going live).

### Captain's Call (`match/captain.js`, `components/room/CaptainCall.jsx`)
- In overs 16 to 20 of each innings, at the end of the over before, **supporters of the bowling team** get "You're the captain. Who bowls the next over?" **in place of** Next Over Call (supporters of the batting team get Next Over Call as usual). In solo, you get it when your team is bowling. 30-second sheet like the other calls. Death overs in the Demo Tour open it first (the demo backs Mumbai Indians, who bowl the first innings).
- The list is that side's bowlers (anyone who has bowled in the match, or the model knows as a bowler, from the playing XI) with **overs left (at most 4 each)** and figures so far (overs-runs-wickets), **never the bowler of the previous over** (`eligibleBowlers`).
- **Scoring uses only the model, never what the over produced** (judge the decision, not the luck). First innings: expected runs conceded in a death over (the bowler's shrunk estimate). Second innings: the chasing side's win probability after the over, from the logistic model with the bowler's expected runs added. You earn **5 points per 0.5 runs saved** (first innings) or **5 points per percentage point of win probability** (second) by which your choice beats the real captain's, with a **minimum of 2 points** for taking part (`captainPoints`). Ledger feature `captain`.
- After the real over the verdict shows the real captain's choice, the model's estimate for both choices and the actual outcome (runs and wickets, display only), and the line **"Model trained on past IPL matches"**.
- **Model**: `scripts/train_captain.py` (pandas and scikit-learn) reads the archive and trains (a) a logistic regression for the chasing side's win from runs needed, balls left, wickets in hand (plus the required rate they imply), (b) expected runs per death over for each bowler, shrunk towards the league average (a bowler's record counts alongside 48 balls of league average). It prints the held-out accuracy (every fifth match held out: 76.3% against a 50.6% baseline, log loss 0.459), exports coefficients and bowler estimates (406 bowlers) to `src/data/captain-model.json`, and does not ship the archive. Honest note: on held-out death overs the shrunk bowler estimate (4.13 runs mean error) is about the same as the league average alone (4.12), so bowler differences in this model are small. A bowler the model does not know is given the league average.
- **Rerun**: `pip install pandas scikit-learn` (only if missing), download `ipl_json.zip` from https://cricsheet.org/downloads/ipl_json.zip, unzip it to a folder, then from the project root: `python scripts/train_captain.py <folder>` (optional second argument: output path; default `src/data/captain-model.json`). DRS pricing: `node scripts/build-reviews-data.mjs <folder>` writes `src/data/ipl-reviews.json`.

### Demo Tour (5b)
- The Review stage is the first simulated review; the Death overs stage opens Captain's Call first. The tour now has DRS Call and Captain's Call steps (8 steps: toss, star picks, next over call, milestone call, play the over, DRS call, captain's call, breakdown). Both features are recorded in the points ledger and appear in the breakdown once they earn points.

## Phase 5c: context-aware odds, death-over sheet, demo room

- **Context-aware odds** (`scripts/build-context-odds.mjs` -> `src/data/ipl-context-odds.json`, 18 buckets, about 4 KB): every full IPL over in the archive is bucketed by phase (overs 1-6, 7-15, 16-20), wickets fallen (0-2, 3-5, 6+) and innings (first or second). A bucket with fewer than 200 overs falls back to a wider one (same phase and wickets across innings, then phase only, then everything); `level` and `ownOvers` record which. Points are still `round(10 / probability)`. `overCall.js probabilities(data, { over, wickets, innings })` reads it (`over` is the 0-based index of the next over). The old `ipl-next-over.json` still works as a flat table. Milestone Call uses the same idea: `ipl-milestones.json` now also holds innings-split tables (`batter50By`, `partnership50By`, `spanBy`) with the same 200 sample floor (`milestones.js ratioFor`). Rerun: unzip the archive, then `node scripts/build-context-odds.mjs <folder>` and `node scripts/build-phase5-data.mjs <folder>`.
- **Run bands** (`RUN_BANDS`): overs 1-15 use 0-5 / 6-9 / 10 or more; overs 16-20 use Under 10 / 10-14 / 15-19 / 20 or more as a 2x2 grid. Wicket and boundary calls are the same in every over. A window stores its `kind` (`early` or `death`) and its `probs`, so settlement uses the bands it was opened with.
- **Death over sheet** (`components/room/DeathOver.jsx`): in overs 16-20, supporters of the bowling team (and the solo player when their team bowls) get Captain's Call on top and Next Over Call with the death bands below in one sheet, one 30-second timer and one "Lock my calls". Under the hood the two windows (`captain.js` and `overCall.js`) open and lock together and settle separately, each recording its own ledger entry (`captain` and `call`). `captain.js deathVerdict` merges the two verdicts into one pop-up. Supporters of the batting team get Next Over Call only. This replaces 5b's "Captain's Call instead of Next Over Call".
- **Demo room** (`demo/useDemoRoom.js`, `demo/bots.js`, `components/rooms/DemoRoomPanel.jsx`): Demo Tour opens inside a local simulated room that has the shape of a `useRoom` session (`session.demo` is true), so the same Match, Chat, Leaderboard and Calls tabs run unchanged and nothing needs Firebase. Banner: "Demo room: you're watching with 4 simulated fans. In Live Match, friends join through a shared link." Four bots, two per team, always labelled (for example "Rohan (bot, MI)"). `botReport(events, ctx)` is pure and seeded: from the event log it works out each bot's Toss Call, Star Picks, Next Over Calls, Milestone Calls, DRS Calls (follow the Simulated reviews switch) and Captain's Calls with plausible variation, and records every award through the points ledger, so bots appear on the leaderboard with team totals and in the "how many in the room got it right" counts; jumping around the timeline gives consistent results. `botChat` writes short varied lines about real moments and emoji reactions. One bot sends the reviewer a Challenge during the middle overs (`botChallenge`, via the same `roomChallenge.js` rules). **Limit**: a bot's DRS award is recorded when the review ball arrives, not at the reveal. "Review taken!" is hidden in the demo.
- **Invite a real friend**: a button in the demo room card creates a real Firebase room (only when rooms are configured) and shows its link and a QR code (`qrcode` package, drawn in theme colours); "Open this room on this device" switches to Live Match in that room.
- **Tour**: 9 steps; the new room step (after Play the over) opens the Chat tab. The Review stage opens DRS Call and the Death overs stage opens the combined sheet (checked in a browser).

## Going live

The replay is a stand-in for a live match. This is how live would work; only the fan button and the server-side locking exist today.
- **Primary trigger: a licensed push data feed.** A cricket data provider with a licence for this use pushes ball-by-ball events (WebSocket or webhook), including review events (who reviewed, the on-field call, and later the final decision). A small server component (a Cloud Function or a Node service) receives them, normalises them to the `MatchFeed` event shape (`match/feed.js`; swap it in at `match/currentMatch.js`) and writes them to the room's shared state. When a review event arrives, **the server** writes `reviews/{id}` with `startedAt` (server timestamp) and `lockAt`, so the start does not depend on any member's phone. No scraping of broadcasts or websites.
- **Backup: the fan button.** If the feed is late or misses a review, "Review taken!" lets 2 different members open it within 10 seconds. It is used only when the feed has not already reported a review for that ball. When the feed later reports the real review, its decision settles the calls (today there is no feed decision, so a fan review is voided; see above).
- **Server-side locking.** The lock time is the server's, never a phone's: `lockAt = startedAt + 20 s`, both set from the database's own clock, and the database rules reject calls after it. Calls are committed as hashes and revealed after the lock, so a player who sees the result early cannot change a call and others cannot copy one. Points decay from the server start time.
- **Different broadcast delays.** TV, cable and streams run 5 to 60 seconds behind each other, and the data feed is usually ahead of all of them, so someone could learn the decision from a friend or a push notification before their own screen shows it. The design: (1) the pop-up opens at the server start for everyone, because the question itself ("a review is pending") is not the answer; (2) the lock stays at the shared server time, so nobody gets extra time; (3) a room setting, "My stream is behind by N seconds" (default taken from a one-tap sync against a known event), holds back each person's reveal, scoreboard update and chat cards by their own delay, while the shared lock does not move; (4) the chat card and verdict wait for the slowest member who has set a delay, up to a cap (about 30 seconds), after which the reveal goes ahead; (5) because the lock is shared, people on slower streams may have to call before they have seen the replay: the 5-second full-points window and the 50% floor keep that fair, and a call is never penalised for the delay. None of the delay handling is built yet.

## Phase 5a: pre-match, Star Picks and phase-based calls

- **Phases** (`match/phases.js`): Powerplay overs 1 to 6, Middle overs 7 to 15, Death overs 16 to 20; a small label sits on the live scoreboard. Windows open at the end of an over for the next one: **Next Over Call** before overs 2 to 6 and 16 to 20; **Milestone Call** before overs 7, 10 and 13 (so it covers overs 7 to 9, 10 to 12, 13 to 15); nothing in between, where the quiet-spell moments (Play the over, Challenge) stay active as before. Over 1 has no window (the match has not started).
- **Pre-match** (`components/prematch/`): shown until the match starts (`events.length > 0` or playing). Your picks lock at that moment, which is the same instant as the innings opening, up to one ball (40 s at 1x) before the first ball is bowled. Picks are remembered per place (solo, or the room code) under `cricngage.prematch`. In a room the host can press Start only after a 2 minute window counted from the room's creation (`prematch.js`); in solo the button skips the wait.
- **Toss Call** (`toss.js`): call which team wins the toss (10 divided by 0.5 = 20 points) and whether the winner bats or bowls (10 divided by that decision's share of all IPL tosses, from `data/ipl-toss.json`). The two parts are independent. The real toss comes from the match file (`info.toss`) and is settled when the match starts.
- **Star Picks** (`starPicks.js`): captain and vice-captain from both XIs (the match file has no role labels, so players are listed by team only). Scoring from the feed: 1 per run, +1 per four, +2 per six, +8 on reaching 30 and a further +16 on reaching 50, 25 per wicket (bowler credit), 8 per catch, run-out or stumping for each fielder named. Captain 2x, vice-captain 1.5x. A live strip shows both players and the total. In a room the rounded total is written under one fixed leaderboard key (`star-total-{id}`) and grows as the match goes; a chat card posts when one ball is worth 12 or more to a pick (`Sagar's captain Samson hits a six: +16`).
- **Milestone Call** (`milestones.js`): at the window, 2 or 3 yes or no calls from the live state: the team reaches the round number (a multiple of 10) whose archive chance is closest to 50%, or the next 10 up when only a total fits, by the end of the span; the batter closest to a fifty (on 25 to 49) reaches 50; the current partnership (10 to 49) reaches 50 before a wicket. Each shows its chance and points (10 divided by the chance, chance clamped to 5% to 95%), and settles the moment it is decided (reached, out, partnership broken, span over, innings over), with a verdict pop-up. Chances come from `data/ipl-milestones.json`, built offline by `scripts/build-phase5-data.mjs` from the Cricsheet archive: the batter's chance by exact score, the partnership's by its runs, and the runs added in the next 3 overs by completed overs and wickets down. The 30-second sheet, lock, auto-lock and 1x rules match Next Over Call. No window opens during a duel.
- **Leaderboard sources**: see the points ledger section; the leaderboard shows the breakdown by feature.
- **Data**: the Phase 5a data is derived from the full archive and shipped as two small files; the archive itself is never committed.

## The AI opponent (ensemble)

- **Predictors** (`predictors.js`), each a distribution over 1..6 for the player's next pick:
  1. frequency; 2. first-order Markov; 3. second-order Markov; 4. human-habits prior (rarely repeats, 4 and 6 favoured when batting, +1/-1 moves); 5. pattern detector (repeats, period 2/3 cycles, constant steps in the last 5 picks); 6. second guess (the player avoids the AI's number from last ball); 7. adaptation, **bowling ensemble only** (the player bowls what the AI has batted most in its last 6 bats). Each predictor declares its `roles`.
- **Weights**: each predictor's score is an exponentially decayed average (`DECAY` 0.8) of the probability it gave the player's actual pick. Weights are scores to the power `SHARPNESS` (3), normalised, so the best recent predictor dominates.
- **Bowling decision**: bowls the most likely player pick; with probability `EXPLORE` (0.08) a random wildcard instead.
- **Batting decision** (`battingPlan`): never take the argmax of expected runs; near-uniform reads make that bat 6 every ball. Instead it **samples** from a blend of
  - *safe*: `P(n) ∝ 1/n`, and
  - *exploit*: softmax over `n * (1 - P(player bowls n))` at `BAT_TEMPERATURE` 1.
  The exploit share is `(top read probability - 1/6) / FULL_EXPLOIT_GAP` (0.2), clamped to 0..1. It never bats the same number more than `MAX_BAT_STREAK` (3) balls running. `ai.sim.test.js` checks this over 600 balls against an always-6 bowler and a random bowler.
- **Memory**: separate histories, AI pick lists (`aiPicks`, for adaptation and the streak rule) and scores for when the player bats and when they bowl. Saved to localStorage key `cricngage.ai-memory` after every ball; reset from Settings. Timed-out balls are not learned from. If the model shape changes, bump `MEMORY_VERSION` so old saved data is discarded by `sanitizeModel`.
- **AI brain panel**: shows the weights, the blended distribution, the safe versus exploit batting mix with per-number batting odds, and the predictor that drove the last decision (the one contributing most to the predicted number). It never shows the read for a ball until that ball is revealed.

---

## Phase 7b: Catch-up Moments

- **Moment selection** (`match/catchup.js`): `candidateMoments` scores wickets (60+, more for a set batter and the death overs), hundreds (95) and fifties (70), sixes (35, 60 in the death overs), fours in the death overs only (25), overs of 15 or more runs (30+), win-chance swings over an over of more than 10 points in the second innings (40+), review decisions (55) and room moments (`roomMoments`, from the points ledger: a big correct call, a Challenge won, the lead changing hands). `rankMoments` takes the top 12 by impact (at least 8 when there are enough), keeps picked moments at least 6 legal balls apart in an innings so one over cannot dominate, and returns them in match order. `momentsSince(events, info, sinceSeq)` only looks at balls already shown.
- **Trigger** (`components/catchup/useCatchup.js`): when balls are on screen the first time (more than 2: you arrived after the start; not in the Demo Tour, which jumps on purpose), and when the tab was hidden for more than 2 minutes (`shouldCatchUp`, Page Visibility API). The prompt is `CatchUpPrompt` (Catch up or Skip). Captions are fetched while the prompt is open.
- **Overlay manager**: the prompt and the story are the `story` overlay, below call sheets and above banners, verdicts and coach marks.
- **Story player** (`components/catchup/StoryPlayer.jsx`, `StoryCard.jsx`, `scenes.jsx`, lazy-loaded): about 4.5 s per card, progress bars on top, tap right or swipe up for next, tap left for back, swipe down or Escape to close, Left and Right arrows, Space or the button to pause. The scenes (ball arc for a six, rolling ball for a four, scattering stumps for a wicket, a ring for a fifty or hundred, and so on) are SVG built from the data; with Reduce effects or `prefers-reduced-motion` they show their last frame. The final card says "You're caught up" with Jump to live.
- **Captions** (`match/captions.js`, `api/caption.py`): at most 12 words. All moments of one catch-up go in ONE request to `/api/caption`, which asks Gemini (`GEMINI_API_KEY`, server only). The model is chosen automatically: `GEMINI_MODEL` if set, otherwise the newest "flash" model that the key can see and that supports `generateContent` (from the ListModels endpoint, remembered 6 hours per warm instance; `gemini-2.5-flash` only if the list cannot be read). If a model is busy (503, 429, 5xx) or missing (404) the next best is tried inside the same 3.5 s budget (up to 3 models), and a busy model is skipped for 5 minutes. A model that times out is rested like a busy one, and the model that last answered is tried first. Thinking is turned right down (`thinkingLevel: minimal` for Gemini 3 and later, `thinkingBudget: 0` for 2.5; if a model rejects it the call is repeated without). The probe gets a longer budget (8.5 s) than a real request (3.5 s). A bad key (400, 401, 403) stops at once. The probe lists every model tried in `tried` with a 3.5 s timeout; the browser gives up after 4 s. Anything wrong (no key, timeout, error, a caption that adds a number or a name that is not in the facts, or is over 12 words) gives `source: fallback` and the browser uses `templateCaption`. Only match facts are sent (`describe`): no nicknames, ids or device details; room moments carry no names. AI captions are cached in Firebase at `captions/{matchId}/{momentId}` (written once; rules in `database.rules.json`, which needs publishing again).
- **Moments page** (`components/pages/MomentsPage.jsx`, route `#/moments`): every moment so far as a card, newest first; a card opens the story from that moment.
- **Demo Tour**: the "Join late" button in the demo bar jumps to the start of over 13 and opens the prompt; the tour has a step for it.
- **Check the function works on Vercel**: `GET /api/caption` returns `{"configured": true}` once the key is set; `GET /api/caption?probe=1` makes one real Gemini call and returns `"live": "ok"` or `"failed"` with the `model` used, where it came from (`model_source`: `env`, `auto` or `default`), the HTTP `status` and Google's `error` message. The key is never in a response.
- **Tests**: `match/catchup.test.js`, `match/captions.test.js`, and `tests/test_caption.py` (`npm run test:api`).

## Phase 7: offline and low-network support

- **Installable, offline after one visit** (`vite.config.js`, vite-plugin-pwa, `generateSW`): the app shell, lazy chunks (story player, intro, QR), self-hosted fonts, icons and the match data and model/odds JSON (bundled into the JS) are precached (21 entries, about 1.2 MB). Demo Tour, solo play and the Moments story player work with no network after one visit. Manifest "CricNgage", theme and background `#080E1F`, icons in `public/icons/` (192, 512 and maskable 512, rendered from the original `icon.svg`). `/api` is excluded from the navigation fallback and has a NetworkOnly route, so caption answers are never cached. Fonts are `@fontsource-variable` packages (Latin subset, `styles/fonts.css`); there are no Google Fonts links.
- **Update prompt** (`registerType: 'prompt'`, `net/pwa.js`): a waiting version shows "New version available" with Refresh and Later in the status strip; nothing is swapped silently. The service worker is registered in production builds only, so test offline behaviour with `npm run build` then `npx vite preview`, not `npm run dev`.
- **Connection notices** (`net/network.js`, `net/netStore.js`, `components/StatusBar.jsx`, `overlays/manager.js pickStatus`): "Offline: demo and solo still work" (browser offline), "Reconnecting… your calls are saved" (online but Firebase `.info/connected` is false in a room), and a 2.5 s "Back online". They are a slim top strip chosen by `pickStatus` (update, offline, reconnecting, notice, back), deliberately outside the modal priority list so a call sheet is never hidden by one.
- **Outbox in rooms** (`net/outbox.js`, `rooms/useRoom.js`): while `.info/connected` is false, chat, reactions, Next Over Calls and DRS call commits wait in memory and go out in order on reconnect (a failed send stops the run so order holds). A queued call whose lock time passed (`lockAt`: the call window's end, or the review's `startedAt + 20 s`) is dropped, with one line: "One queued call was too late and was not sent." Awards, cards and Star Picks totals are left to the Firebase SDK's own write queue. Limit: the outbox lives in memory, so closing the tab while offline loses it.
- **Delayed feed** (`net/delayed.js`, `hooks/useDelayedFeed.js`): no new ball for longer than 40 s divided by the speed plus 8 s, while playing, shows "Score may be delayed" on the score bug (in the header on wide screens). If 3 or more balls then arrive at once, one Catch-up prompt is offered instead of replaying them (banners and effects already fire only for a single new ball). The replay feeds run on local timers, so this is unit tested and not easy to trigger in a browser.
- **Low-data mode** (`fx/fx.js`, `low: null | true | false`): auto on when `navigator.connection` reports Save-Data or 2G, unless you choose in Settings. It sets `effectsOff` and `motionOff` (no backdrop animation, confetti, banners) and turns sound off, plus: caption requests are skipped (template captions; also used whenever the device is offline), the Star Picks total is written at most once a minute, and avatars are still and lighter (no role badge). A "Low data" pill sits in the header.
- **Tests**: `net/net.test.js`, `fx/fx.test.js`. Checked in a browser on a production build at 390 and 1280 px: offline reload, Demo Tour and story player offline, update prompt, two-window room reconnect with queued chat arriving in order, slow 3G (cold load 8 s, repeat load under 1 s), Save-Data.

## Phase 6c: polish, broadcast moments, crowd and momentum

- **Overlay manager** (`overlays/manager.js`, `OverlayContext.jsx`, wired in `MatchApp`): `pickOverlay` returns the one visible overlay by priority DRS, death-over sheet, call sheets, broadcast banner, verdict, coach mark. A lower overlay waits and keeps its state: a call sheet that is hidden keeps counting down (`CallSheet` reads `useOverlayHidden`), a verdict waits until the sheets close, a coach mark appears only when nothing else is open, and a banner that has waited 2.5 s is dropped. A new sheet needs `overlay="..."` if it is not an ordinary call sheet.
- **Confetti**: about 1.2 s (`FX_MS`), rendered into `#fx-behind` (behind the page and sheets, above the stadium), then removed. Win badge and loss line sit below the verdict card.
- **Broadcast banners** (`match/banners.js`, `overlays/useBanners.js`, `components/broadcast/Banner.jsx`): "SIX!", "FOUR!", "WICKET!", "FIFTY: name", "HUNDRED: name" with the player's avatar and the over's ball trail, 1.2 s, only when exactly one new ball arrived (a jump gives none), skipped when Reduce effects is on. They are computed from the balls shown, so a held-back DRS ball cannot leak.
- **Living crowd** (`fx/sound.js`, `components/stadium/useCrowd.js`, `match/tension.js`): Web Audio only, no audio files, so no credits file is needed. A murmur whose loudness, brightness and swell follow `tension` (close chase, wickets, late overs), a roar on a six or four, a groan on a wicket, an "ooh" on a dot ball in overs 16 to 20, a soft tick in the last 5 seconds of a call. Muted by default; the header has a sound toggle (`SoundToggle`); it stops when the tab is hidden, in a duel, or with Reduce effects.
- **Momentum ribbon** (`match/momentum.js`, `components/pages/MomentumRibbon.jsx`): second innings only, the chasing side's win chance from the trained model in `captain-model.json` (`winProbability`), team colours on each side, a pulse and a "Swing" label when it moves by more than 10 points over the last 6 legal balls. Hidden in the first innings.
- **Micro-interactions**: the ring turns red in the last 5 s; locking a call fires a "Locked" stamp (`overlays/stamp.js`, `LockStamp`); totals count up (`ui/CountUp`); empty states use `ui/Empty` (icon plus one line).
- **Chat on phones**: the reactions and message input (`.chat__dock`) are pinned above the tab bar in the Room tab.
- **Share card** (`share/shareCard.js`): "Share result" on the final standings draws a 1080 by 1350 PNG (match, top 3, team totals, app name) on a canvas in theme colours; the Web Share API with a file on phones (coarse pointer), a download elsewhere. The model and the share-or-download choice are unit tested.
- **Tests**: `match/phase6c.test.js`, `share/shareCard.test.js`. If all test files fail with "reading 'config'", stop the dev server and run `npx vitest run --maxWorkers=4`.

## Design system: Floodlit Rivalry v2

v2 builds on the system below (still true unless this block says otherwise).

- **Tokens**: `--c-accent` is now the action red (`--c-action`, white ink, `--c-action-text` on dark); the team you back is `--c-me` and `--c-me-text`, used for identity edges, avatars and the score bug. Reds: `--c-leather` is the wicket. Scene tokens: `--c-ground*`, `--c-sky-*`, `--c-stand*`, `--c-floodlight-core`, `--c-strip`, `--c-tennis`. Card tokens `--c-card*`. Motion tokens `--dur-*`, `--ease-spring`. Never hard-code colours.
- **Stadium backdrop** (`components/stadium/`, `styles/stadium.css`): four SVG layers (sky, ground and pitch, stands with a flickering crowd, floodlight towers) behind every page, in a 'wide' or 'tall' geometry by window shape. `useMatchEffects` lights the towers one by one when the match starts and returns a six or wicket effect only when exactly one new ball arrived (jumps trigger nothing). A DRS review dims it.
- **Intro** (`components/intro/`, lazy): a short drone shot before Home, once per session (`cricngage.intro-seen`), skippable; static and auto-continuing when effects are off.
- **Avatars** (`components/avatars/`): `PlayerAvatar` (jersey in team colours, initials, role badge from the log) and `FanAvatar` (head, shoulders, cap; moods). No logos or photos. A player's role is unknown until they appear in the log.
- **Celebrations** (`components/celebrate/`): wins get a flash, confetti, a counting points value and a cheering fan; wins above 50 points are big; losses dim, shake the card and scatter stumps with a kind line. Used by `CallVerdict`, `OverResult` and `ResultScreen`.
- **Matchday UI**: pinned score bug under 1200 px (`pages/ScoreBug.jsx`), broadcast scoreboard with batter, non-striker and bowler avatars, leaderboard with `TugOfWar` and rank arrows (`rooms/rankChange.js`), chat bubbles with avatars.
- **Libraries**: Radix (Dialog as `ui/ResponsiveSheet`, Tabs, Tooltip, Switch), framer-motion, lucide-react (re-exported from `components/icons.jsx`). Sheets are bottom sheets on phones and centred from 768 px; a non-dismissible call sheet blocks Escape, outside tap and swipe.
- **Effects** (`fx/`): `cricngage.fx` holds `{ reduce, sound }`. Reduce effects and `prefers-reduced-motion` stop the backdrop animation, confetti, flips and sound. Crowd sound (Web Audio) is off by default.
- **Limit**: Radix modal sheets make the page behind inert, so a verdict or coach mark over an open sheet is read-only.

### Floodlit Rivalry (v1, still the base)

Formerly "Floodlit Gully". Indian street cricket under stadium floodlights, now themed by the rivalry on the pitch: a night-sky base, the two teams' colours, and the team you back as your own accent. All UI work follows this system.

### Theme (`src/theme/rivalry.js`, tokens in `src/styles/theme.css`)

- **Derived from the match.** `themeFor(teams, supported)` returns `{ a, b, me }` (team slugs); `applyTheme` writes them on the root as `data-team-a`, `data-team-b` and `data-me`, and `useRivalryTheme` does this from the Home screen and from `MatchApp`. Team A is the team you back (so the gradient reads from your side), team B the other; before you choose, the match's second team leads. `theme.css` holds the colours per team slug; `rivalry.js` has no colours.
- **Team tokens** (each has `fill`, `ink` for text on the fill, and `text` for text on the night base): Mumbai `--c-mi-*` (blue `#004BA0`, gold `--c-mi-gold`), Chennai `--c-csk-*` (yellow `#F9CD05`), and `--c-default-*` for any other team. To add a team: a block of tokens, a `data-team-a`, `data-team-b` and `data-me` rule, and its slug in `THEMED` in `rivalry.js`.
- **Your accent**: `--c-accent` (fills: buttons, active tab edge), `--c-accent-ink` (text on those fills), `--c-accent-text` (the accent as text, lines and icons on the dark base), `--c-accent-2` (a small second accent: Mumbai gold). Older rules using `--c-ball` and `--c-ball-ink` resolve to the accent.
- **Rivalry gradient** (`--rivalry-gradient`, `--rivalry-wash`): sparingly, on the Home hero and as a thin edge on the live scoreboard and the rail wordmark. Never behind blocks of text.
- **No logos or official marks.** Real team names from the match data only.
- **Contrast**: `src/theme/theme.test.js` reads `theme.css` and checks WCAG AA (4.5:1) for cream and chalk text on every base, leather red text, cream on the leather fill, and each team's ink on its fill and its text colour on the base. Change a colour, then run the test.

### Colour (CSS variables in `src/styles/theme.css`)

| Token | Value | Use |
|---|---|---|
| `--c-pitch` | `#080E1F` | page background, night sky tinted deep navy |
| `--c-surface` | `#0F1830` | cards, panels |
| `--c-surface-raised` | `#17223F` | buttons, raised tiles |
| `--c-line` | `#26345A` | dividers |
| `--c-cream` | `#F4EFD9` | primary text, floodlight cream (neutral) |
| `--c-chalk` | `#A3AECB` | secondary text |
| `--c-leather` / `--c-leather-text` | `#C2272D` / `#FF7B80` | wickets and danger: fills / text |
| `--c-accent*` | per team | the team you back (see above) |

Never hard-code colours in components or CSS; add a token to `theme.css` instead.

### Type

- **Big Shoulders Display** (`--font-display`): scores, numbers, headings, button labels. Sentence case, no forced capitals.
- **DM Sans** (`--font-body`): body copy, helper text. Both load from Google Fonts in `index.html`.

### Spacing, cards and hierarchy

- **Spacing scale**: 4, 8, 12, 16, 24, 32, 48 (`--space-1` to `--space-7`). No other gaps or paddings.
- **Fewer boxes**: group related information with spacing and a thin divider (`.group`, `.group__title`); use a filled surface (`.panel`) only for a real card, with no border. The live scoreboard is the one featured card, with the rivalry edge.
- **One primary action per page**: Match centre: Play or Resume; Play: the current moment's action, or Play a friendly duel when there is none; Home: the two large choices.
- **Signature details kept**: split-flap flip on revealed numbers (`SplitFlap`), floodlight glow pulse on a six, chalk crease lines on the background, tape-stripe accents (in the accent colour, sparingly).

### Pages and navigation (`src/layout/`, `src/components/pages/`)

- **Routes** (kept in the URL hash by `usePage`: `#/match`, `#/play`, `#/calls`, `#/room`, so back works and `/room/CODE` links are untouched): Home (the landing screen, chosen in `App.jsx`), **Match centre** (scoreboard on narrow and mid screens, replay controls, ball strip, the current moment), **Play** (Play the over with Challenge, Friendly duel), **Calls** (points breakdown, active and past calls), **Room** (chat, leaderboard, members; in solo, create or join a room).
- **Navigation**: `AppShell` shows a bottom tab bar under 768 px and a left rail from 768 px. Items: Home (when there is somewhere to go back to), Match, Play, Calls, Room. A dot on Match shows when a call is open; Room shows the unread chat count. Duels, results and setup stay full screens outside the shell.
- **Overlays**: call sheets, the death-over sheet, DRS, verdicts, challenge sheets, the coach mark and settings are rendered outside the shell, so they sit over any page.
- **Layout**: under 768 one column. 768 to 1199: rail, page, and a collapsible side panel with a compact leaderboard and the room chat (collapsed by default under 1000 px). 1200 and up (to 1440): rail and three columns: left (live scoreboard, phase label, toss line, Star Picks strip, match timeline of wickets and sixes), centre (the page), right (compact leaderboard and room chat). `useBreakpoint` gives `narrow`, `mid` or `wide`; components render the layout that applies, so nothing is duplicated.
- **Demo Tour bar**: a slim sticky bar with stage chips, a "Simulated reviews" switch (with an info icon), icon buttons with tooltips (start or skip tour, restart, exit demo) and a collapsible Timeline drawer with the scrubber and markers. Coach marks are at most 2 lines.
- **Home**: a hero with the rivalry gradient, the one-line pitch and the two teams, then two large choices (Live Match, Demo Tour) side by side from 768 px.

### Copy

- Every explanation is one sentence or at most 2 or 3 short bullet points (`.bullets`); detail goes behind an info icon (`InfoTip`: opens on hover, focus or tap, Escape closes). Labels are in sentence case and plain words. Feature names keep their names (Toss Call, Next Over Call).

### Avoid

- Generic dashboard styling (KPI cards in grids, soft drop shadows everywhere), purple gradients, glassmorphism and blur.
- Emoji anywhere in the UI, except the six chat reactions.
- Team logos and real player photos. Real player and team names are fine when they come from the match data; never invent them.

### Accessibility and layout

- Mobile first. Design at 375 px wide, then enhance at 768, 1280 and 1440.
- Minimum tap target 48 x 48 px (`--tap-min`); small icons get a 48 px hit area.
- Visible focus states on every interactive element (`:focus-visible` ring, cream).
- Respect `prefers-reduced-motion`: no flips, pulses or slides; values change instantly. Game timing (the countdown) still runs.
- Announce reveals and results through an `aria-live` region.
- WCAG AA contrast for text (tested, see Theme).

## Web app and server (`VITE_API_URL`)

- **One public setting.** `VITE_API_URL` is the server's address (origin only, no `/api/v1`). Unset: no server is called and the app behaves as it does with Firebase alone. Never put a secret in a `VITE_` setting.
- **API client** (`src/api/`): guest login on first use, token in localStorage with the server it came from, renewed with `POST /auth/refresh` before it runs out, sent as `Authorization: Bearer`. A 401 logs in again and retries once. Trade-off: scripts on the page could read the token; it only identifies a guest and nothing of value is behind it.
- **Experiences tab** (only with a server): `experiences/booking.js` (rules), `experiences/store.js` (hold, cancel, mock pay; no React), `components/experiences/` (screens). The server judges counts, prices and expiry. An active hold is kept in localStorage.
- **Rooms with a server** (`rooms/serverCalls.js`, `serverSync.js`, `useServerCalls.js`): Next Over Call and Milestone Call are sent to and settled by the server, and their leaderboard points come from it (`mergeScores` puts them into the room's score shape, so the ledger is unchanged). Every other feature, chat and presence stay on Firebase. The phone that makes the server room (the first Firebase host) opens and settles the questions, so if it leaves the room, those two features stop earning points even though Firebase hands the host role on.
- **Server settings**: `CORS_ORIGINS` lists the sites allowed to call it (localhost is always allowed).
- **Tests**: `npm test` includes the client, booking flow, booking screens (drawn to HTML) and room sync. On Windows run it from a path with a capital drive letter (`C:\...`), or the runner fails with "reading 'config'".
- **Sleeping server** (`api/wake.js`): the app pings `GET /api/v1/ping` when it opens and when the Experiences tab is used, retries for up to 90 s, and shows a chip and a "Waking the server" state. Never a blank screen.
- **Host hand-over**: pressing Leave passes the server host role to the next online member (`POST /rooms/{id}/host`, `serverSync.handOver`); each client reads its role from the leaderboard. A closed tab does not hand over.
- **Under the hood** (`#/hood`, `components/hood/`, `server/app/routes/ops.py`): hidden page for the `OPS_KEY` holder: concurrency lab, counters, consistency checks and architecture notes. The key stays in React state only.
- **Deploying** (Render and Neon): `server/DEPLOY.md`.
- **Tickets** (`server/app/tickets.py`, `routes/tickets.py`, migration `0005`): every booking has a 10-character random `reference` (31-letter alphabet, `secrets`). `GET /tickets/verify/{ref}` (no login) returns event, tier, seats and `paid`, never a name or price; `POST /tickets/find` needs reference plus guest name and answers a plain "Not found" for any wrong pair; `GET /tickets/me` lists paid, held and expired (cancelled left out), newest first. The web ticket (`components/tickets/TicketCard.jsx`) is a white card with a QR code of `/verify/REF` (`tickets/qr.js`), opened by `VerifyPage` (a path route, only with a server).
- **Profile** (`routes/profile.py`, `profile/`, `components/profile/ProfileChip.jsx`): `GET` and `PATCH /me`. The chip (live app with a server, never the Demo Tour; its own row under the header on phones) shows name, rank and points. Rank points are the guest's server ledger total (Next Over Call and Milestone Call in rooms); thresholds only in `profile/rank.js`. Sign out drops the login, clears the hold and booking store, and in a room leaves it first (warning the host).
- **Two kinds of points** (`profile/labels.js`): "Rank points (from room calls)" are the server ledger total (Next Over Call and Milestone Call in server-backed rooms) and alone decide the rank; "This match, this device" is the device ledger total for the match on screen (every feature). The chip shows both; the profile sheet and, with a server, the Calls page's "Your points" say which counts for rank.
- **Accounts** (`server/app/accounts.py`, `routes/accounts.py`, migration `0006`; web `profile/account.js`, `components/profile/AccountForms.jsx`): everyone starts as a guest. `POST /auth/account` adds a username (3 to 20 letters, digits, underscores; unique ignoring case, index on `lower(username)`) and an argon2id password hash to the same `users` row, so id, tickets, points and rooms stay. `POST /auth/login` signs in: one 401 "Wrong username or password" for every wrong pair, an unknown username is checked against a dummy hash for equal time. Failures are counted in `login_failures` per username (5) and per IP (20) in 15 minutes, then a 15-minute lock (429); limits only in `config.py`. A 422 never echoes the request body (`main.py` handler), and nothing logs a password. The client marks an account login with its username, and says so when it ran out (24 h, `SESSION_HOURS`). The profile menu has Save my tickets and Sign in for a guest; signing in or signing out as a guest warns what is left behind; in a room both leave the room first. Experiences asks a guest still called "Guest" for a display name once (Skip allowed; not in the Demo Tour). No email, so no password reset, email check or Google sign-in.
- **Demo stock reset** (`server/reset_demo_stock.py`): one transaction that locks every tier, deletes booking seats, bookings, holds and counters (in that order), and restores each tier to its `seed.py` capacity (lab tier `LAB_CAPACITY`) with `next_seat` 1. Keeps users, accounts, rooms, calls, ledger, login failures. `--dry-run`, and the word `RESET` to confirm. Counters on Under the hood count real requests only: the lab calls `place_hold` directly, so its conflicts never reach `counters.refused` (tested in `test_ops.py`).
- **Test guard** (`server/tests/guard.py`): pytest stops before connecting unless `TEST_DATABASE_URL`'s host is `127.0.0.1` or `localhost`, and never prints the address.
- **Room replay rule**: a control writes to the room only when it changes something (a same-value write restamps the time and rewinds everyone to the last saved ball), and a shown ball is never taken back (`match/syncFeed.js`).
