"""reset_demo_stock.py, run against the local test database only (tests/guard.py checks the host)."""
import os

from sqlalchemy import text
from sqlalchemy.orm import Session

import reset_demo_stock
from app.db import get_engine
from app.inventory import LAB_TIER_ID
from seed import TIERS, seed
from tests.helpers import call, close, guest, join, make_room, open_window, settle
from tests.test_booking import cancel, hold, pay

KEY = "test-ops-key-0123456789"
KEPT = ["users", "rooms", "room_members", "call_windows", "calls", "ledger_entries", "login_failures",
        "ball_events", "events", "tiers", "alembic_version"]
REMOVED = ["booking_seats", "bookings", "holds", "counters"]


def counts(tables):
    with get_engine().connect() as connection:
        return {t: connection.execute(text(f"select count(*) from {t}")).scalar_one() for t in tables}


def tiers():
    with get_engine().connect() as connection:
        return connection.execute(text("select t.id, t.name, t.capacity, t.available, t.next_seat from tiers t")).all()


def used_stock(client, monkeypatch):
    """Everything a day of testing leaves behind: bookings, holds, a lab run, a room with points,
    an account, a failed sign-in and some counters."""
    with Session(get_engine()) as session:
        seed(session)
    buyer, _ = guest(client, "Sagar")
    events = client.get("/events", headers=buyer).json()
    lounge = client.get(f"/events/{events[0]['id']}/tiers", headers=buyer).json()[0]
    club = client.get(f"/events/{events[0]['id']}/tiers", headers=buyer).json()[1]
    assert pay(client, hold(client, lounge["id"], buyer, 6).json()["id"], buyer).status_code == 200
    assert hold(client, club["id"], buyer, 3).status_code == 201  # a hold still running
    other, _ = guest(client)
    cancel(client, hold(client, club["id"], other, 2).json()["id"], other)  # a cancelled one
    assert hold(client, lounge["id"], other, 40).status_code in (409, 422)  # a refusal: a counter
    monkeypatch.setenv("OPS_KEY", KEY)
    assert client.post("/ops/lab", json={"attempts": 60}, headers={"X-Ops-Key": KEY}).json()["winners"] == 50
    host, _ = guest(client, "Host")
    room_id = make_room(client, host)
    join(client, room_id, buyer)
    window = open_window(client, room_id, host, points=10)
    call(client, window, buyer, "yes")
    close(client, window, host)
    settle(client, window, host, "yes")
    assert client.post("/auth/account", json={"username": "demo_user", "password": "a good password"}, headers=buyer).status_code == 200
    client.post("/auth/login", json={"username": "demo_user", "password": "wrong password"})
    return buyer, lounge


def test_dry_run_and_a_wrong_word_change_nothing(client, monkeypatch, capsys):
    used_stock(client, monkeypatch)
    before = counts(KEPT + REMOVED), tiers()
    assert reset_demo_stock.main(["--dry-run"]) == 0
    out = capsys.readouterr().out
    assert "booking seats: 6" in out and "bookings: 1" in out and "holds: 53" in out
    assert "Lounge" in out and "Lab seats" in out and "Dry run: nothing was changed." in out
    assert reset_demo_stock.main([], ask=lambda _: "reset") == 1  # the word is RESET, exactly
    assert "Not confirmed" in capsys.readouterr().out
    assert (counts(KEPT + REMOVED), tiers()) == before


def test_reset_restores_every_tier_and_keeps_users_rooms_and_points(client, monkeypatch, capsys):
    buyer, lounge = used_stock(client, monkeypatch)
    kept = counts(KEPT)
    assert reset_demo_stock.main([], ask=lambda _: " RESET ") == 0
    out = capsys.readouterr().out
    assert "Removed: 6 booking seats, 1 bookings, 53 holds" in out
    assert "Every tier adds up: capacity = available + held + sold." in out
    assert "DOES NOT ADD UP" not in out

    assert counts(REMOVED) == dict.fromkeys(REMOVED, 0)
    assert counts(KEPT) == kept
    starting = {name: places for name, places, _, _ in TIERS}
    for tier_id, name, capacity, available, next_seat in tiers():
        expected = 50 if tier_id == LAB_TIER_ID else starting[name]
        assert (capacity, available, next_seat) == (expected, expected, 1), name

    # the account, its points and its room are still there; its old tickets are gone
    signed_in = client.post("/auth/login", json={"username": "demo_user", "password": "a good password"})
    assert signed_in.status_code == 200
    me = client.get("/me", headers={"Authorization": f"Bearer {signed_in.json()['token']}"}).json()
    assert (me["points"], me["tickets"]) == (10, 0)

    # booking works again from seat 1, and the full Lounge can be bought
    again = pay(client, hold(client, lounge["id"], buyer, 6).json()["id"], buyer).json()
    assert again["seats"] == [1, 2, 3, 4, 5, 6]


def test_running_it_twice_is_safe(client, monkeypatch, capsys):
    used_stock(client, monkeypatch)
    assert reset_demo_stock.main([], ask=lambda _: "RESET") == 0
    after_first = counts(KEPT + REMOVED), tiers()
    capsys.readouterr()
    assert reset_demo_stock.main([], ask=lambda _: "RESET") == 0
    assert "Removed: 0 booking seats, 0 bookings, 0 holds, 0 counters" in capsys.readouterr().out
    assert (counts(KEPT + REMOVED), tiers()) == after_first


def test_it_never_prints_the_database_address(client, monkeypatch, capsys):
    used_stock(client, monkeypatch)
    reset_demo_stock.main(["--dry-run"])
    out = capsys.readouterr().out
    assert "Database: a database on this computer." in out
    url = os.environ["DATABASE_URL"]
    for part in (url, url.split("@")[-1], url.split("//")[-1].split("@")[0]):
        assert part not in out


def test_it_stops_without_database_url(monkeypatch, capsys):
    monkeypatch.delenv("DATABASE_URL")
    assert reset_demo_stock.main(["--dry-run"]) == 2
    assert "DATABASE_URL is not set" in capsys.readouterr().out
