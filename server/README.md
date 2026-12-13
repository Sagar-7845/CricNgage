# CricNgage server

A small API for rooms, timed calls, points and a leaderboard. Python (FastAPI), PostgreSQL, SQLAlchemy 2, Alembic and pytest.

The web app in the project root does **not** use this server yet; it still uses Firebase.

## Run it locally (Windows PowerShell)

You need Python 3.12 and Docker. Run these from the `server` folder.

```powershell
# 1. Python packages
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt

# 2. Settings: copy the example, then fill in the three values
Copy-Item .env.example .env

# 3. A database (use the same password as in your .env)
$env:POSTGRES_PASSWORD = Read-Host "Database password"
docker run -d --name cricngage-postgres -e POSTGRES_PASSWORD -p 127.0.0.1:5433:5432 postgres:16
docker exec cricngage-postgres psql -U postgres -c "create database cricngage" -c "create database cricngage_test"

# 4. Load .env into this terminal (the code reads environment variables only)
Get-Content .env | Where-Object { $_ -match '^\w+=' } | ForEach-Object { $n, $v = $_ -split '=', 2; Set-Item "env:$n" $v }

# 5. Tests, then tables, then the server
.\.venv\Scripts\python -m pytest -v
.\.venv\Scripts\alembic upgrade head
.\.venv\Scripts\uvicorn app.main:app --port 8000
```

Then open `http://127.0.0.1:8000/docs` to try the API in the browser.

If the container already exists, `docker start cricngage-postgres` is enough for step 3.

## Endpoints (all under `/api/v1`)

| Endpoint | Who | What it does |
|---|---|---|
| `POST /auth/guest` | anyone | New guest user and a token that lasts 60 minutes |
| `POST /rooms` | logged in | Create a room; you become the host |
| `POST /rooms/{id}/join` | logged in | Join as a fan |
| `POST /rooms/{id}/windows` | host | Open a call window that locks after `lock_seconds` |
| `POST /windows/{id}/calls` | member | Make a call; needs an `Idempotency-Key` header |
| `POST /windows/{id}/close` | host | Lock the window early |
| `POST /windows/{id}/settle` | host | Set the right answer and pay points once |
| `GET /rooms/{id}/leaderboard` | member | Ranked totals |
| `GET /health` | anyone | Is the server up and the database reachable |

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
No passwords to store or leak. The token is signed with `JWT_SECRET`, so the server can trust it without keeping sessions. It expires after 60 minutes, and the algorithm is fixed on the server.

### Waiting in line for a database connection
The first version froze under 600 requests: every worker thread was waiting for a database connection, while the requests holding connections were waiting for a thread. Now at most 40 requests (the number of connections) use the database at once, and the rest wait without holding a thread. A test sends 600 requests to check it.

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

## Limits (not built yet)

- A choice is any text up to 50 characters; a window does not list its allowed answers.
- The host decides the right answer. Nothing checks it against the match.
- `ball_events` is ready, but no endpoint writes to it yet.
- No rate limiting, so one person can create many guests.
- Anyone who knows a room's id can join it.
- A token cannot be refreshed or cancelled before it expires.
- The limit of 40 connections is per server process. Running several processes needs a smaller number each, or a connection pooler.
- Not deployed.
