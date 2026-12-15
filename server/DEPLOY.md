# Putting the server online

Three free plans: **Neon** holds the database, **Render** runs the server, **Vercel** runs the web app. Do the steps in this order. Commands are for Windows PowerShell, run from the `server` folder.

Never paste a connection string or a key into a file in this project, a chat or a screenshot.

## 0. Check the free limits yourself

These change, so this file does not quote them. Look them up before you rely on them.

| Where | What to check |
|---|---|
| Render | How long until an idle free service sleeps, how long waking takes, monthly running hours, bandwidth, available regions |
| Neon | Monthly compute hours, storage, how long until an idle database suspends, connection limit for the free compute size, available regions |
| Vercel | Terms and limits of the plan you use |

Pick the **same region** (or the closest pair) for Render and Neon. Every request makes several trips to the database.

## 1. Neon: create the database

Create a project and a database. Press **Connect** and you will see a connection string. A switch or checkbox labelled "Connection pooling" changes it between:

- **Direct**: the host looks like `ep-name-123456.region.aws.neon.tech`
- **Pooled**: the same with `-pooler` added: `ep-name-123456-pooler.region.aws.neon.tech`

**Use the direct string**, for the server and for migrations.

- This is one server process that keeps 5 connections open, so Neon's pooler has nothing to add.
- A direct connection behaves like the PostgreSQL the tests run on: row locks and prepared statements need no special care.
- Neon's documentation says to use the direct string for migrations.

The pooled string is meant to work too: it is PgBouncer in "transaction mode", a row lock lives inside one transaction, and the server switches prepared statements off when the address contains `-pooler`. **This has not been tested through a pooler.** Step 2 tests it on your own Neon database, so run it before you ever switch.

Paste the string as Neon gives it. The server adds the driver name and, for `neon.tech`, `sslmode=require` if it is missing.

## 2. From your laptop: check, migrate, seed

Set the variable **only in this terminal**. `Read-Host -AsSecureString` keeps the string off the screen and out of the command history.

```powershell
python -m venv .venv                                 # only the first time
.\.venv\Scripts\pip install -r requirements.txt

$secret = Read-Host "Neon DIRECT connection string" -AsSecureString
$env:DATABASE_URL = [System.Net.NetworkCredential]::new('', $secret).Password

.\.venv\Scripts\python check_database.py             # every line should say PASS
.\.venv\Scripts\alembic upgrade head                 # makes the tables
.\.venv\Scripts\python seed.py                       # 3 events; safe to run twice

Remove-Item env:DATABASE_URL                         # forget it
```

`check_database.py` creates one scratch table and drops it again. To check the pooled string as well, set `DATABASE_URL` to it and run only `check_database.py`.

**Do not run `pytest` while `DATABASE_URL` or `TEST_DATABASE_URL` points at Neon.** The tests empty every table. `tests/guard.py` now refuses to start unless `TEST_DATABASE_URL`'s host is `127.0.0.1` or `localhost`.

After any later change to the tables, run `alembic upgrade head` again this way **before** deploying the new code.

## 3. Render: the server

New, then **Web Service**, then your GitHub repository.

| Setting | Value |
|---|---|
| Branch | the branch that has this code |
| Root Directory | `server` |
| Runtime | Python |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Health Check Path | `/api/v1/ping` |

Use `/api/v1/ping`, not `/api/v1/health`. Render calls the health check every few seconds, and `health` asks the database each time, so Neon would never get to sleep.

### Environment variables (Render, "Environment")

| Name | Needed | Value |
|---|---|---|
| `DATABASE_URL` | yes | the Neon **direct** string |
| `JWT_SECRET` | yes | a long random string, 32 characters or more |
| `CORS_ORIGINS` | yes | your web app's address(es), comma-separated (see below) |
| `PYTHON_VERSION` | yes | `3.12.6` |
| `OPS_KEY` | no | 16 characters or more; switches on the "Under the hood" page |
| `DB_POOL_SIZE` | no | database connections kept open, default 5 |
| `MAX_ACTIVE_HOLDS` | no | unpaid holds per person, default 2 |
| `HOLD_SECONDS` | no | how long a hold lasts, default 300 |
| `SWEEP_SECONDS` | no | how often expired holds are swept, default 10 |

`PORT` is set by Render. The version is also in `server/.python-version`, but Render's documentation only promises to read that file at the repository root, so set the variable too.

To make a random key straight into the clipboard, without showing it:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))" | Set-Clipboard
```

### `CORS_ORIGINS`: which sites may call the server

Production has one address. Every Vercel **preview** gets a new one, so a `*` is allowed for those. It stands for letters, digits and dashes only:

```
https://your-project.vercel.app,https://your-project-*-your-team.vercel.app
```

Copy the exact shape from a real preview address. Keep your team or account name at the end, so that someone else's project cannot match.

## 4. Check the live server

```powershell
python smoke.py https://your-server.onrender.com
```

Every line should say PASS (13 steps, the last two sign up and sign in). It waits up to 90 seconds for a sleeping server. It leaves behind two guests, a room and one mock booking.

## 5. Vercel: tell the web app where the server is

In the Vercel project: **Settings**, then **Environment Variables**.

- Name `VITE_API_URL`, value `https://your-server.onrender.com` (no `/api/v1`, no slash at the end).
- Tick **Production** and **Preview**.
- Save, then **redeploy** both. The value is built into the app, so an existing deployment does not change.

`VITE_API_URL` is public: anyone can read it in the built app. Never put a secret in a `VITE_` variable. To go back to Firebase only, delete the variable and redeploy.

Then open the site, go to **Experiences**, hold a place and pay with the mock payment. For the hidden page, add `#/hood` to the address and type your `OPS_KEY`.

## Fresh stock before a demo

`reset_demo_stock.py` removes every booking, booking seat and hold, and the Under the hood counters, then gives each tier its capacity from `seed.py` back (the lab tier 50). Users, accounts, rooms, calls, points, login failures and Alembic's table are kept. It shows everything first and asks you to type `RESET`. Running it twice is safe.

```powershell
$secret = Read-Host "Neon DIRECT connection string" -AsSecureString
$env:DATABASE_URL = [System.Net.NetworkCredential]::new('', $secret).Password
.\.venv\Scripts\python reset_demo_stock.py --dry-run   # look first: changes nothing
.\.venv\Scripts\python reset_demo_stock.py             # type RESET when asked
Remove-Item env:DATABASE_URL
```

Every account's "My tickets" is empty afterwards. Close any open Experiences page that is holding places before you run it, and reload pages afterwards: a page open during a reset has not been tested.

## What to expect on free plans

- **The first visit after a quiet spell is slow.** The app shows "Waking the server" and keeps trying. A room's first call window may pass before the server is awake.
- **The database sleeps when nothing is happening.** The server only sweeps for expired holds while there are holds.
- **One server process.** Do not add workers (`--workers`) without lowering `DB_POOL_SIZE`: each worker keeps its own connections.
- **Rate limits: sign-in only.** Anyone can create guests. Use a long `OPS_KEY`, because wrong guesses at it are not slowed down.
- **Sign-in lock.** 5 failed sign-ins on one username, or 20 from one address, within 15 minutes lock it for 15 minutes. The per-username lock is reliable. The per-address one is weaker on Render: Render sets `FORWARDED_ALLOW_IPS=*`, so uvicorn takes the client address from the first `X-Forwarded-For` entry, which a client can set itself. `smoke.py` adds 2 failures to your own address each run.
- **Passwords cannot be reset.** There is no email service, so there is no reset, no email check and no Google sign-in.

## Host hand-over: what is not covered

When the host presses **Leave**, the role passes to the next member who is online and on the server, so Next Over and Milestone calls keep scoring.

It does **not** happen if the host closes the tab, locks the phone for good, loses signal or the battery dies. Then nobody can open or settle new server questions in that room. Points already paid stay. Firebase still hands over the replay controls, so the match goes on. If the same person returns in the same browser while their login is still valid (up to an hour after the last renewal), they are still the host and scoring resumes. Otherwise, make a new room.

A question that becomes due in the few seconds during a hand-over can be missed.
