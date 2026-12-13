<div align="center">

# CricNgage

### Watch IPL with friends. Call the next over. Win bragging rights.

A points-only companion app for group cricket viewing: timed calls on what happens next, DRS reviews, quick duels against a learning AI, and a shared room leaderboard.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Realtime%20DB-FFCA28?logo=firebase&logoColor=black)
![Gemini](https://img.shields.io/badge/Gemini-captions-4285F4?logo=googlegemini&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-offline%20ready-5A0FC8?logo=pwa&logoColor=white)
![Tests](https://img.shields.io/badge/tests-417%20JS%20%2B%2029%20Python-2EA44F)

</div>

> The app replays a **real IPL match** (CSK v MI, Cricsheet data) as if it were live. The feed layer is built so a licensed live feed can replace it without UI changes.

---

## Table of contents

- [The problem](#the-problem)
- [The idea](#the-idea)
- [Features](#features)
- [Architecture](#architecture)
- [How AI is used](#how-ai-is-used)
- [System design highlights](#system-design-highlights)
- [What makes it different](#what-makes-it-different)
- [Expected impact](#expected-impact)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Project layout](#project-layout)
- [Roadmap and scaling](#roadmap-and-scaling)
- [Credits](#credits)

---

## The problem

- IPL is the most followed cricket tournament, and cricket is the most popular sport in India.
- Group viewing is **passive**: the match is on TV while predictions get lost in the group chat.
- Fantasy and betting apps pick teams **before** the match, rely on real money and ignore the moment-to-moment fun.
- Latecomers feel lost, and slow or broken networks ruin the experience.

## The idea

> **Make every over a decision. Make every decision social.**

Friends join a room, back a team, make short timed calls, and earn **points** (never money). A shared leaderboard keeps score.

---

## Features

| Feature | What it does |
|---|---|
| **Match Room** | Scoreboard, ball-by-ball ticker, phase label (Powerplay, Middle, Death) |
| **Toss Call** | Call the toss winner and their choice. Rarer calls pay more |
| **Star Picks** | Captain (2x) and vice-captain (1.5x), scored from real runs, wickets and catches |
| **Next Over Call** | 30 seconds to call runs band, wicket and boundary for the next over |
| **Milestone Call** | Yes/no calls such as "Will this batter reach 50?" |
| **DRS Call** | A review pauses the match; call "Decision stands" or "Overturned" in 20 seconds, with a heartbeat countdown and third-umpire reveal |
| **Captain's Call** | In the death overs, choose the next bowler and get scored against a trained model |
| **Play the over** | A one-over duel in the real bowler's or batter's role, compared with the real over |
| **Challenge** | Head-to-head claim with a friend, secret picks, one counter-offer |
| **Friendly duel** | Hand cricket against an AI that learns your habits |
| **Rooms** | Share link or QR code, team-wise members, chat and reactions, leaderboard, share card |
| **Catch-up Moments** | Joined late? A short story of the 8 to 12 biggest moments with AI captions |
| **Broadcast feel** | Stadium backdrop, six/four/wicket banners, optional crowd sound, win-probability ribbon |
| **Demo Tour** | A 3-minute guided tour with four simulated bot fans, no friends needed |
| **Offline and low-data** | Installable PWA, reconnect banners, queued actions, Low-data mode |

### A typical over

```mermaid
sequenceDiagram
    participant P as Players
    participant A as App
    participant L as Points ledger
    A->>P: Over ends: Next Over Call opens (30 s)
    P->>A: Pick runs band / wicket / boundary
    A->>P: Calls lock, "Locked" stamp
    A->>P: Next over plays, ball by ball
    A->>L: Settle each call against the real over
    L->>P: Verdict pop-up, leaderboard updates
```

---

## Architecture

### System overview

```mermaid
flowchart LR
    subgraph Client["Browser (React PWA)"]
        UI["Pages and overlays"]
        Logic["Pure game logic<br/>odds, scoring, call windows"]
        Ledger["Points ledger<br/>single source of truth"]
        Feed["MatchFeed interface"]
        SW["Service worker<br/>offline cache"]
        Outbox["Outbox<br/>queued room writes"]
    end

    subgraph Data["Bundled data"]
        Match["Cricsheet match log"]
        Odds["Odds and model JSON<br/>built offline"]
    end

    subgraph Cloud["Cloud"]
        FB[("Firebase Realtime DB<br/>rooms, chat, scores, reviews")]
        Fn["Vercel function<br/>/api/caption"]
        Gem["Gemini"]
    end

    Match --> Feed
    Feed --> Logic
    Odds --> Logic
    Logic --> Ledger
    Ledger --> UI
    UI --> Outbox
    Outbox <--> FB
    UI -- "catch-up captions" --> Fn
    Fn --> Gem
    SW -. "precaches shell and data" .-> Client
```

### Shared replay: everyone sees the same ball

```mermaid
flowchart TD
    Host["Host controls<br/>play, pause, speed"] -->|"writes position, speed, playing, at"| DB[("Room replay state")]
    DB --> C1["Phone 1<br/>computes ball from server clock"]
    DB --> C2["Phone 2<br/>computes ball from server clock"]
    DB --> C3["Phone 3<br/>computes ball from server clock"]
```

### Fair real-time calls (commit and reveal)

```mermaid
sequenceDiagram
    participant H as Host
    participant DB as Database (server clock)
    participant P as Player
    H->>DB: Start review: startedAt, lockAt = +20 s
    P->>DB: Write call as a hash (choice + secret salt)
    Note over DB: Rules reject writes after lockAt
    DB-->>P: Others see only hashes
    P->>DB: After lock: reveal choice and salt
    DB-->>P: Hash must match, then points are tallied
```

### Offline and reconnect

```mermaid
flowchart LR
    Act["Chat, reaction or call"] --> Q{"Connected?"}
    Q -- yes --> Send["Send now"]
    Q -- no --> Box["Queue in order"]
    Box --> Back["Connection returns"]
    Back --> Chk{"Call lock time passed?"}
    Chk -- no --> Send
    Chk -- yes --> Drop["Drop and tell the user"]
```

### Overlay priority

Only one overlay shows at a time. A lower one waits and keeps its state.

```mermaid
flowchart LR
    DRS --> Death["Death-over sheet"] --> Call["Call sheets"] --> Story["Catch-up"] --> Banner["Broadcast banner"] --> Verdict --> Coach["Coach mark"]
```

---

## How AI is used

| Where | Technique | Why it matters |
|---|---|---|
| **AI opponent** | Ensemble of 6 to 7 predictors (frequency, Markov, pattern detection) weighted by recent accuracy | Learns how you play, cannot be exploited, explains itself in an "AI brain" panel |
| **Win probability** | Logistic regression trained on past IPL matches (76.3% held-out accuracy vs 50.6% baseline) | Drives the momentum ribbon and Captain's Call scoring |
| **Captain's Call** | Expected runs per death over for 406 bowlers, shrunk toward the league average | Judges your **decision**, not the luck of one over |
| **Odds and payouts** | Probabilities from about 47,000 real overs and 990 real reviews, split by phase, wickets and innings | Rarer calls pay more: `points = 10 / probability` |
| **Catch-up captions** | Gemini, one request per catch-up, facts only, output validated | Short story captions that never invent a number or name, with prewritten fallbacks |

**Responsible by design:** Gemini receives only match facts (no names, IDs or device data), the API key stays on the server, and the app works fully without AI.

> Honest note: on held-out death overs the bowler-specific estimate is about the same as the league average, so differences between bowlers in this model are small.

---

## System design highlights

- **Swappable data source:** the UI depends only on the `MatchFeed` interface.
- **Pure logic, no UI inside:** all rules are plain functions with injectable randomness, so they are deterministic and tested.
- **Single points ledger:** idempotent keys mean repeating an award changes nothing.
- **Distributed consistency:** shared replay clock with server offset, host election with a grace period, presence via `onDisconnect`.
- **Cheat resistance:** commit-reveal hashes plus server-side lock rules in the database.
- **Resilience:** in-order outbox, service worker precache, graceful degradation (no AI: templates; no Firebase: solo mode).
- **Accessibility:** WCAG AA contrast tested, reduced-motion support, 48 px tap targets, `aria-live` announcements.

---

## What makes it different

| Typical fantasy or betting app | CricNgage |
|---|---|
| Pick a team before the match | Decide **every over** |
| Real money | **Points only**, no money, no "bet" wording |
| Solo | **Rooms** with chat, leaderboard and Challenges |
| Static odds | Odds from **real IPL data**, rarer calls pay more |
| Luck decides | **Model-judged** decisions in Captain's Call |
| Late join = lost | **Catch-up story** of the big moments |
| Needs good network | **Offline and low-data** modes |
| Hard to demo | **3-minute Demo Tour** with bot fans |

---

## Expected impact

> These are expected effects, to be validated in a pilot.

- A decision in every over keeps viewers involved for the whole match.
- The leaderboard, chat and Challenges give friends a reason to invite each other.
- The catch-up story lowers drop-off for latecomers.
- A personal points total and a share card create return visits.
- Offline and low-data support widens reach.
- **Metrics to track:** calls per user per match, session length, room size, invites sent, day-7 return rate, catch-up completion.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, framer-motion, Radix UI, lucide-react |
| Realtime | Firebase Realtime Database (no login) |
| AI and ML | Python (pandas, scikit-learn) for offline training, Google Gemini for captions |
| Backend | One Vercel Python serverless function |
| Data | Cricsheet IPL ball-by-ball (ODC-By) |
| PWA | vite-plugin-pwa and Workbox, self-hosted fonts |
| Testing | Vitest, Python unittest |
| Hosting | Vercel |

---

## Getting started

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run test:api   # Python caption function tests
npm run build      # production build into dist/
npx vite preview   # test the PWA and offline mode (the service worker runs only in a build)
```

### Try it fast

1. Open the app and choose **Demo Tour** for a 3-minute guided run with four simulated bot fans.
2. Or choose **Live Match** to play the replay in real time and create a room.

### Optional configuration

| What | How |
|---|---|
| **Rooms** | Copy `.env.example` to `.env` and fill in the `VITE_FIREBASE_*` values. Without them the app works solo. Publish `database.rules.json` in the Firebase console. |
| **AI captions** | Set `GEMINI_API_KEY` on Vercel (server only). Optionally set `GEMINI_MODEL`. Check `GET /api/caption`. |
| **Retrain models** | `python scripts/train_captain.py <archive folder>` and `node scripts/build-context-odds.mjs <archive folder>` (see `CLAUDE.md`). |

---

## Project layout

```
api/            Vercel Python function for captions
scripts/        offline data and model building
src/
  game/         hand-cricket rules and the learning AI
  match/        feed, odds, calls, DRS, captain model, catch-up
  points/       the points ledger
  rooms/        Firebase adapter and shared replay clock
  net/          connection state, outbox, delayed-feed detection
  overlays/     overlay manager
  components/   UI (pages, calls, rooms, catch-up, stadium)
  data/         Cricsheet match and derived odds JSON
public/icons/   PWA icons
```

Deeper rules for every phase are in [`CLAUDE.md`](CLAUDE.md).

---

## Backend (`server/`)

A separate FastAPI and PostgreSQL API for rooms, timed calls, points and the leaderboard, with its own tests. The web app does not use it yet. How to run it and why it is built this way: [`server/README.md`](server/README.md).

---

## Roadmap and scaling

- **Live matches:** connect a licensed ball-by-ball feed through `MatchFeed`; a server writes review events and lock times; per-user delay settings handle different broadcast delays.
- **More coverage:** all IPL matches and teams, then other T20 leagues, ODIs, Tests and other sports.
- **Smarter AI:** live win probability, player form, personalised call suggestions, multilingual captions.
- **Social:** accounts, friends, season-long leagues, college and office tournaments, creator rooms.
- **Scale:** sharded realtime state or a WebSocket service, feed behind a Cloud Function and CDN, per-match caption cache, rate limits.
- **Safety:** moderation, report button, parental controls.

---

## Credits

- Ball-by-ball data: [Cricsheet](https://cricsheet.org) (ODC-By 1.0).
- All art is original: no team logos, official marks or player photos.
- Team and player names come from the match data.
- Points only: no money, prizes or rewards.
