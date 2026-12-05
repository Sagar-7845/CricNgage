# CricNgage

A companion web app for friends watching a live cricket match together. It is built as a React + Vite single-page app.

## Status

- **Phase 1 (done): Matchup Duel.** A solo six-ball hand cricket duel against an AI opponent that learns your picks.
- Later phases (not started) will add multiplayer and watch-along features. Do not build them unless asked.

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
  App.jsx                  screen routing (start -> duel -> result), keeps the AI model across rematches
  game/                    pure logic: no React and no DOM. Everything here is unit tested.
    duel.js                hand cricket rules: balls, innings, target, result, toss
    ai.js                  opponent model: frequency + first-order Markov prediction
    flow.js                duel state machine (ready -> countdown -> reveal) as a pure reducer
    *.test.js              Vitest tests
  components/              UI only. Components read game state and dispatch actions; they hold no rules.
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
- AI: predicts the player's next number from a blend of overall frequency and a first-order Markov model (what the player picked after their previous number), with some random exploration. It bowls its prediction and avoids its prediction when batting. Its read and confidence are shown after each ball; the result screen shows how often it guessed right.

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
- Team logos and real player photos or names.

### Accessibility and layout

- Mobile first. Design at 360px wide, then enhance.
- Minimum tap target 48 x 48px (`--tap-min`).
- Visible focus states on every interactive element (`:focus-visible` ring in ball colour).
- Respect `prefers-reduced-motion`: no flips, pulses or slides; values change instantly. Game timing (the countdown) still runs.
- Announce reveals and results through an `aria-live` region.
