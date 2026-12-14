"""Test setup. The tests use a real PostgreSQL database (TEST_DATABASE_URL), because the rules
being tested (unique constraints, row locks) live inside the database."""
import os
import socket
import threading
import time

import pytest

from tests.guard import test_database_problem

test_url = os.environ.get("TEST_DATABASE_URL", "")
# first of all, before anything connects: only a database on this computer (tests/guard.py)
if problem := test_database_problem(test_url):
    pytest.exit(problem, returncode=1)
if test_url == os.environ.get("DATABASE_URL"):
    pytest.exit("TEST_DATABASE_URL must not equal DATABASE_URL: the tests empty every table", returncode=1)
os.environ["DATABASE_URL"] = test_url  # from here on, the app and Alembic use the test database
os.environ["HOLD_SECONDS"] = "300"
os.environ["SWEEP_SECONDS"] = "3600"  # the sweep stays quiet unless a test asks for it
os.environ["CORS_ORIGINS"] = "https://cricngage.example"  # stands in for the Vercel site

import httpx  # noqa: E402
import uvicorn  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.db import get_engine  # noqa: E402
from app.main import app  # noqa: E402

SERVER_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TABLES = "login_failures, counters,booking_seats, bookings, holds, tiers, events, ledger_entries, calls, call_windows, ball_events, room_members, rooms, users"


@pytest.fixture(scope="session", autouse=True)
def schema():
    """Build the tables with the real migrations, so the migrations are tested too."""
    config = Config(os.path.join(SERVER_DIR, "alembic.ini"))
    config.set_main_option("script_location", os.path.join(SERVER_DIR, "migrations"))
    command.downgrade(config, "base")
    command.upgrade(config, "head")


@pytest.fixture(autouse=True)
def clean_tables(schema):
    """Every test starts with empty tables."""
    with get_engine().begin() as connection:
        connection.execute(text(f"truncate {TABLES} restart identity cascade"))


@pytest.fixture(scope="session")
def server(schema):
    """A real server on a free port, so that parallel requests are truly parallel."""
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    running = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    thread = threading.Thread(target=running.run, daemon=True)
    thread.start()
    deadline = time.time() + 10
    while not running.started:
        assert time.time() < deadline, "the test server did not start"
        time.sleep(0.05)
    yield f"http://127.0.0.1:{port}/api/v1"
    running.should_exit = True
    thread.join(timeout=5)


@pytest.fixture
def client(server):
    # trust_env=False: never send test requests through a proxy
    limits = httpx.Limits(max_connections=200, max_keepalive_connections=200)
    with httpx.Client(base_url=server, timeout=60, limits=limits, trust_env=False) as c:
        yield c
