# CricNgage server

A small API with two parts: rooms with timed calls and a leaderboard, and match experience booking. Python (FastAPI), PostgreSQL, SQLAlchemy 2, Alembic and pytest.

The web app in the project root uses this server only when `VITE_API_URL` is set (booking, and Next Over and Milestone calls in rooms). To put it online, see [DEPLOY.md](DEPLOY.md).

## Run it locally (Windows PowerShell)

You need Python 3.12 and Docker. Run these from the `server` folder.

```powershell
# 1. Python packages
python -m venv .venv
.\.venv\Scripts\pip install -r requirements-dev.txt

# 2. Settings: copy the example, then fill in the three values
Copy-Item .env.example .env

# 3. A database (use the same password as in your .env)
$env:POSTGRES_PASSWORD = Read-Host "Database password"
docker run -d --name cricngage-postgres -e POSTGRES_PASSWORD -p 127.0.0.1:5433:5432 postgres:16
docker exec cricngage-postgres psql -U postgres -c "create database cricngage" -c "create database cricngage_test"

# 4. Load .env into this terminal (the code reads environment variables only)
Get-Content .env | Where-Object { $_ -match '^\w+=' } | ForEach-Object { $n, $v = $_ -split '=', 2; Set-Item "env:$n" $v }

# 5. Tests, then tables, sample events and the server
.\.venv\Scripts\python -m pytest -v
.\.venv\Scripts\alembic upgrade head
.\.venv\Scripts\python seed.py
.\.venv\Scripts\uvicorn app.main:app --port 8000
```

With the server running, `python smoke.py http://127.0.0.1:8000` checks every step of the two main flows.

Then open `http://127.0.0.1:8000/docs` to try the API in the browser.

If the container already exists, `docker start cricngage-postgres` is enough for step 3.

## Endpoints (all under `/api/v1`)

| Endpoint | Who | What it does |
|---|---|---|
| `POST /auth/guest` | anyone | New guest user and a token that lasts 60 minutes |
| `POST /auth/refresh` | logged in | A fresh token for the same user, for up to 24 hours after the first login |
| `POST /rooms` | logged in | Create a room; you become the host |
| `POST /rooms/{id}/join` | logged in | Join as a fan |
| `POST /rooms/{id}/windows` | host | Open a call window that locks after `lock_seconds` |
| `POST /windows/{id}/calls` | member | Make a call; needs an `Idempotency-Key` header |
| `POST /windows/{id}/close` | host | Lock the window early |
| `POST /windows/{id}/settle` | host | Set the right answer and pay points once |
| `GET /rooms/{id}/windows` | member | The questions, your answers, and how many picked each once locked |
| `GET /rooms/{id}/leaderboard` | member | Ranked totals |
| `POST /rooms/{id}/host` | host | Hand the host role to another member (`player_ref`) |
| `GET /health` | anyone | Is the server up and the database reachable |
| `GET /ping` | anyone | Is the server awake (no database) |
| `POST /ops/lab`, `GET /ops/counters`, `GET /ops/checks` | `X-Ops-Key` header | The "Under the hood" page |

| Error code | Meaning |
|---|---|
| 401 | Not logged in: no token, a bad token or an expired one |
| 403 | Logged in but not allowed (not a member, or not the host) |
| 404 | No such room or window |
| 409 | Conflict: already made a call, key reused, or settling a window that is still open |
| 422 | The request is not shaped correctly (for example no `Idempotency-Key`) |
| 423 | Locked: the window has closed |

## Design choices, in simple words

### The database enforces the important rules
Code can have bugs, and two requests can arrive at the same moment. A database constraint holds anyway.

| Rule | How the database enforces it |
|---|---|
| One call per user per window | unique on `calls (window_id, user_id)` |
| Points are paid once | unique on `ledger_entries (user_id, source_type, source_id)` |
| One host per room | a unique index that only covers rows where the role is host |
| A ball is recorded once | unique on `ball_events (match_id, seq)` |
| Ball history is never rewritten | a trigger refuses `UPDATE` and `DELETE` |

### The server's clock decides, never the phone's
A phone's clock can be wrong or changed on purpose. The lock time is calculated by the database (`clock_timestamp()`), and checked by the database. With several servers there is still only one clock.

### Idempotency: safe retries
On a bad network a phone may send the same call twice because it never saw the reply. Each call carries an `Idempotency-Key`.
- Same key and same choice: you get the saved result again, identical to the first. This also works after the lock, because the call was accepted in time.
- Same key with a different choice, or a second call: `409`.

### Many identical requests at once
Checking "is there a call already?" and then inserting is not enough: two requests can both see "no". So the insert itself says "do nothing if it is already there" (`ON CONFLICT DO NOTHING`), and the server then reads back what is stored.

### Row locks: calls against settle
A call takes a **shared** lock on its window, so many calls run together. Close and settle take an **exclusive** lock, so they wait for calls in progress and nothing slips in half-way.

### Settle only once
The first settle sets the status to `settled` and writes the points in **one transaction**: both happen or neither does. A later settle sees the status and only reports the result, even if it sends a different answer. The unique constraint on the ledger is a second safety net.

You cannot settle a window that is still open. Otherwise a host could publish the answer while others are still calling.

### A ledger instead of a "total points" column
Every point is one row that says who, why and how much. A total is the sum of the rows, so it can never drift away from its history, and you can explain any score.

### Guest login with a short-lived JWT
No passwords to store or leak. The token is signed with `JWT_SECRET`, so the server can trust it without keeping sessions. It expires after 60 minutes, and the algorithm is fixed on the server. A token that still works can be swapped for a new one, so a long match does not turn you into a stranger; after 24 hours you log in again.

### Which web pages may call the server (CORS)
A browser only lets a page call another address if that server allows it. Pages on `localhost` are always allowed. List the others in `CORS_ORIGINS` (comma-separated), for example `https://your-site.vercel.app`. Then give the web app the server's address in `VITE_API_URL`. Both are public, not secrets.

### What the web app adds to a room
- A window can name every allowed answer and what each pays (`choice_points`), because a rare answer is worth more.
- A window has a `ref`, the web app's name for the question, so opening it twice opens it once.
- A member can give a `player_ref`, the web app's own player id, so the two leaderboards can be matched.

### Waiting in line for a database connection
The first version froze under 600 requests: every worker thread was waiting for a database connection, while the requests holding connections were waiting for a thread. Now at most as many requests as there are connections (`DB_POOL_SIZE`, default 5) use the database at once, and the rest wait without holding a thread. A test sends 600 requests to check it.

### Settings only from the environment
Nothing secret is in the code, and `.env` is git-ignored. The tests refuse to start if `TEST_DATABASE_URL` is the same as `DATABASE_URL`, because they empty every table.

### Migrations
Alembic keeps the table changes as versioned files, so every copy of the database can be built the same way. The tests build their tables with these migrations.

## What the tests prove

| Claim | Test |
|---|---|
| 100 identical calls sent together make exactly 1 call | `test_100_parallel_identical_submissions_create_one_call` |
| A late call is refused | `test_a_late_call_is_refused` |
| A fan cannot open, settle or close | `test_a_fan_cannot_open_close_or_settle` |
| Settling twice (or 20 times at once) pays once | `test_settling_twice_gives_points_once`, `test_parallel_settles_give_points_once` |
| Leaderboard totals equal the ledger | `test_leaderboard_totals_equal_the_ledger` |

## Match experience booking

Sells packages for a match **by count** (Lounge, Club, General), not from a seat map. All events, teams and venues are invented. **Payment is a mock: no money moves and no card is asked for.**

`python seed.py` creates 3 events with 3 tiers each. It is a script, not an API, and running it twice adds nothing.

| Endpoint (any logged-in guest) | What it does |
|---|---|
| `GET /events` | List the events |
| `GET /events/{id}/tiers` | Tiers with prices and places left |
| `POST /tiers/{id}/holds` | Set places aside for 5 minutes; needs an `Idempotency-Key` header |
| `DELETE /holds/{id}` | Cancel your hold and give the places back |
| `POST /holds/{id}/pay` | **Mock** payment: turns your hold into a booking with seat numbers |
| `GET /bookings/me` | Your bookings |

| Code | When |
|---|---|
| 403 | The hold belongs to someone else |
| 404 | No such event, tier or hold |
| 409 | Not enough places, key reused for a different request, paying a cancelled hold, or cancelling a paid one |
| 410 | Paying a hold that has expired |
| 422 | More places than the tier allows per booking, or a badly shaped request |

Optional settings: `HOLD_SECONDS` (default 300), `SWEEP_SECONDS` (default 10) and `MAX_ACTIVE_HOLDS` (default 2).

### Design choices, in simple words

**The one rule.** `capacity = available + active holds + sold`. A test checks it repeatedly while 20 shoppers hold, pay, cancel and let holds expire at the same time.

**Money is whole paise.** Decimals in a computer can be off by a tiny amount. Whole numbers cannot. The fee is `base // 10`: a fraction of a paisa is dropped, so base 24826044 gives fee 2482604. The server works out every price; the client only says how many places.

**Never sell more than there is.** "Check how many are left, then subtract" lets two people both see the last place. So the check and the subtraction are one statement: `UPDATE ... SET available = available - n WHERE available >= n`. A database `CHECK` also refuses a count below zero.

**One change at a time per tier.** Every action that changes counts first locks the tier's row. Requests for the same tier queue; other tiers carry on. Everyone locks the tier before the hold, so two requests cannot deadlock.

**Safe retries.** A hold needs an `Idempotency-Key`. The same key and request returns the same hold, even if the tier has filled up since. The database keeps `(user, key)` unique, which also catches one key being sent to two different tiers at once.

**A limit per person.** At most 2 unpaid holds at once, or one person could set every place aside. The count is taken while the person's own row is locked, so two requests for two different tiers cannot both see "only one so far".

**Holds expire.** The database's clock sets and checks the expiry. Places come back in two ways: when someone reads or changes that tier, and through a background sweep for tiers nobody is looking at.

**Paying twice is harmless.** A paid hold returns its booking again, and `bookings.hold_id` is unique, so there can never be a second one.

**Seat numbers.** Each tier remembers its `next_seat`. A booking takes the next numbers in order, so a group sits together. `(tier, seat_no)` is unique as a safety net. Paid bookings cannot be cancelled, so numbers are never reused.

**All or nothing.** Booking, seats, seat counter and hold status are saved in one transaction.

### What the booking tests prove

| Claim | Test |
|---|---|
| 20 buyers of 2 places on 5: exactly 2 win, 18 get 409, 1 left | `test_20_parallel_holds_of_2_on_5_places` |
| The count never goes below zero | `test_available_never_goes_below_zero` |
| 100 identical requests make 1 hold | `test_100_parallel_holds_with_the_same_key_create_one_hold` |
| One key sent to two tiers takes places once | `test_one_key_sent_to_two_tiers_at_once_makes_one_hold` |
| Expired holds come back, on read and by sweep | `test_an_expired_hold_returns_its_count_when_read`, `..._through_the_background_sweep` |
| Paying twice gives one booking; too late gives 410 | `test_paying_twice_gives_one_booking`, `test_paying_after_expiry_is_refused` |
| Parallel payments never share a seat | `test_parallel_payments_never_give_the_same_seat_twice` |
| The fee is exactly 10 percent in paise | `test_the_fee_is_exactly_ten_percent_in_paise` |
| Cancelling returns the count once | `test_cancelling_returns_the_count_once` |

Removing the "enough places left" rule makes the tests show a count of -113. Removing seat safety makes them show the same seat sold many times.

### Booking limits (not built yet)

- No real payment, refunds or cancelling a paid booking.
- The hold limit is per guest login. Someone who makes new guests gets a new allowance; there is no rate limit.
- Requests for one tier are handled one at a time. That is simple and correct, but a very popular tier would become a queue.

## Under the hood (operations)

Set `OPS_KEY` (16 characters or more) to switch these on; without it they answer 404.

- **Concurrency lab.** Up to 500 buyers (default 200) rush a tier of 50 places that exists only for this, through `place_hold`, the same function the booking endpoint uses. It runs inside the server: at most `DB_POOL_SIZE` attempts are in the database at one moment. While it runs, other requests wait their turn.
- **Counters** (table `counters`): repeats answered from saved results, conflicts (409), late calls (423) and expired holds. The lab's own attempts are not counted.
- **Checks**: for every tier, capacity = available + held + sold; for every room, leaderboard total = ledger total.

The web page is at `#/hood`.

## Limits (not built yet)

- A window opened with plain `points` accepts any text up to 50 characters; with `choice_points` only the listed answers.
- The host decides the right answer. Nothing checks it against the match.
- `ball_events` is ready, but no endpoint writes to it yet.
- No rate limiting, so one person can create many guests.
- Anyone who knows a room's id can join it.
- A token cannot be cancelled before it expires, and a stolen one could be renewed for up to 24 hours.
- The host role passes on only when the host leaves on purpose (see [DEPLOY.md](DEPLOY.md)).
- `DB_POOL_SIZE` is per server process. Running several processes needs a smaller number each, or a connection pooler.
- Not deployed.
