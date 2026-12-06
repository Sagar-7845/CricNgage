# CricNgage

A companion web app for friends watching a live cricket match together. It is built as a React + Vite single-page app.

## Status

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
    preferences.js         remembered team + challenge points (localStorage), team codes
    syncFeed.js            MatchFeed that follows the room's shared replay clock
  data/                    Cricsheet match file + derived head-to-head (see data/README.md)
  rooms/                   multiplayer (Firebase Realtime Database); pure rules plus a thin adapter
    firebase.js            the ONLY place Firebase is initialised (reads VITE_FIREBASE_*); null if unset
    roomApi.js             every database read and write for a room
    useRoom.js             React hook for one room: subscriptions, host hand-over, chat, awards
    syncReplay.js          shared replay clock: position from { position, speed, playing, at }
    members.js scores.js chat.js roomChallenge.js code.js identity.js preferences.js   pure, tested
  hooks/useMatchFeed.js    subscribe React to a MatchFeed
  MatchApp.jsx             the match companion (solo, or a room via the `session` prop)
  components/              UI only. Components read game state and dispatch actions; they hold no rules.
    room/                  Match Room, contest setup, comparison, live strip, Next Over Call
    call/                  reusable call UI: CallSheet, CallVerdict, CallChip
    rooms/                 room UI: entry, room card, tab bar, chat, leaderboard, challenge sheet, room duel
  styles/
    theme.css              THE single source of colours, fonts, spacing and motion tokens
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
- **Navigation**: in a room a bottom tab bar has Match, Chat, Leaderboard and Calls. Call sheets, verdicts and challenge sheets appear over any tab. Duels and results are full screens without the bar. No call sheet or verdict opens during a duel.
- **Emoji exception**: the six chat reactions are emoji on request. Nothing else in the UI uses emoji.
- **Testing**: pure room logic (codes, members and host, shared clock, scores, chat limits, challenge reveal, takeover) is unit tested. The database adapter is exercised by hand with two browser windows. Do not leave a dev server running while the tests run if they start failing with "reading 'config'": clear `node_modules/.vitest-cache` and re-run.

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

## Design system: Floodlit Gully

All UI work must follow this system. Indian street cricket under stadium floodlights: a taped tennis ball, chalk creases drawn on a dark pitch, a hand-turned scoreboard, a burst of light when someone clears the rooftops.

### Colour (CSS variables in `src/styles/theme.css`)

| Token | Value | Use |
|---|---|---|
| `--c-pitch` | `#0B1410` | page background, night-pitch green-black |
| `--c-surface` | `#121F19` | cards, panels |
| `--c-surface-raised` | `#1A2A22` | buttons, raised tiles |
| `--c-line` | `#2A3D33` | borders, dividers |
| `--c-cream` | `#F4EFD9` | primary text, floodlight cream |
| `--c-chalk` | `#9DA69C` | secondary text, muted chalk grey |
| `--c-ball` | `#C8F02E` | primary action, tennis-ball yellow-green |
| `--c-ball-ink` | `#0B1410` | text on ball-coloured fills |
| `--c-leather` | `#C2272D` | wickets, danger, leather red |

Never hard-code colours in components or `app.css`; add a token to `theme.css` instead.

### Type

- **Big Shoulders Display** (`--font-display`): scores, numbers, headings, button digits. Tall, condensed, uppercase for labels.
- **DM Sans** (`--font-body`): body copy, helper text.
- Both load from Google Fonts in `index.html`.

### Signature details

- **Split-flap flip** whenever a number is revealed (picks, runs, stats): use the `SplitFlap` component.
- **Floodlight glow pulse** on a six: a soft radial bloom from the top of the screen.
- **Chalk crease lines**: faint cream lines on the background and as section dividers.
- **Tape-stripe accents**: diagonal stripes like insulation tape on a tennis ball or bat grip, used sparingly on headers and primary panels.

### Avoid

- Generic dashboard styling (KPI cards in grids, soft drop shadows everywhere), purple gradients, glassmorphism and blur.
- Emoji anywhere in the UI.
- Team logos and real player photos. Real player and team names are fine when they come from the match data (Match Room, contest duels); never invent them.

### Accessibility and layout

- Mobile first. Design at 360px wide, then enhance.
- Minimum tap target 48 x 48px (`--tap-min`).
- Visible focus states on every interactive element (`:focus-visible` ring in ball colour).
- Respect `prefers-reduced-motion`: no flips, pulses or slides; values change instantly. Game timing (the countdown) still runs.
- Announce reveals and results through an `aria-live` region.
