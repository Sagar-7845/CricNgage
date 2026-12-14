"""The "Under the hood" endpoints: the key, the concurrency lab, the counters and the checks."""
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import get_engine
from app.inventory import LAB_EVENT_ID, LAB_TIER_ID
from seed import seed
from tests.helpers import call, close, guest, open_window, settle, setup_room
from tests.test_booking import hold, make_tier, pay, wait_for_expiry

KEY = "test-ops-key-0123456789"
OPS = {"X-Ops-Key": KEY}


@pytest.fixture(autouse=True)
def ops_key(monkeypatch):
    monkeypatch.setenv("OPS_KEY", KEY)


def counters(client):
    return client.get("/ops/counters", headers=OPS).json()


def checks(client):
    return client.get("/ops/checks", headers=OPS).json()


def test_the_key_is_needed(client, monkeypatch):
    for path in ("/ops/counters", "/ops/checks"):
        assert client.get(path).status_code == 403
        assert client.get(path, headers={"X-Ops-Key": "wrong"}).status_code == 403
    assert client.post("/ops/lab", headers={"X-Ops-Key": "wrong"}).status_code == 403

    for unsafe in ("", "short"):  # not set, or too short to be a password: switched off
        monkeypatch.setenv("OPS_KEY", unsafe)
        assert client.get("/ops/counters", headers={"X-Ops-Key": unsafe}).status_code == 404


def test_the_lab_sells_exactly_its_places_and_resets_each_run(client):
    for _ in range(2):
        run = client.post("/ops/lab", headers=OPS).json()
        assert (run["attempts"], run["winners"], run["conflicts"], run["errors"], run["places_left"]) == \
            (200, 50, 150, 0, 0)
        assert run["at_once"] == 5 and run["milliseconds"] > 0
    small = client.post("/ops/lab", json={"attempts": 10}, headers=OPS).json()
    assert (small["winners"], small["places_left"]) == (10, 40)
    assert client.post("/ops/lab", json={"attempts": 5000}, headers=OPS).status_code == 422


def test_the_lab_never_touches_real_inventory_and_buyers_never_see_it(client):
    with Session(get_engine()) as session:
        seed(session)
    buyer, _ = guest(client)
    events = client.get("/events", headers=buyer).json()
    before = client.get(f"/events/{events[0]['id']}/tiers", headers=buyer).json()

    client.post("/ops/lab", headers=OPS)

    assert client.get(f"/events/{events[0]['id']}/tiers", headers=buyer).json() == before
    assert client.get("/events", headers=buyer).json() == events
    assert client.get(f"/events/{LAB_EVENT_ID}/tiers", headers=buyer).status_code == 404
    assert hold(client, str(LAB_TIER_ID), buyer).status_code == 404
    assert counters(client)["conflicts"] == 0  # the lab's refusals are not counted as real ones


def test_the_counters_count_real_events(client, monkeypatch):
    assert counters(client) == {"repeats_answered": 0, "conflicts": 0, "late_calls": 0, "expired_holds": 0}
    room_id, host, _, ((fan, _),) = setup_room(client)
    window_id = open_window(client, room_id, host)
    key = str(uuid.uuid4())
    call(client, window_id, fan, "yes", key)
    call(client, window_id, fan, "yes", key)  # a repeat
    call(client, window_id, fan, "no")  # a conflict
    close(client, window_id, host)
    call(client, window_id, host, "yes")  # too late
    settle(client, window_id, host, "yes")
    settle(client, window_id, host, "yes")  # a repeat
    monkeypatch.setenv("HOLD_SECONDS", "1")
    event_id, tier_id = make_tier(capacity=5)
    buyer, _ = guest(client)
    hold(client, tier_id, buyer, quantity=2, key="k")
    hold(client, tier_id, buyer, quantity=2, key="k")  # a repeat
    hold(client, tier_id, buyer, quantity=11, key="other")  # over the limit per booking: 422, not counted
    hold(client, tier_id, guest(client)[0], quantity=4)  # not enough places: a conflict
    wait_for_expiry()
    client.get(f"/events/{event_id}/tiers", headers=buyer)  # releases the expired hold

    assert counters(client) == {"repeats_answered": 3, "conflicts": 2, "late_calls": 1, "expired_holds": 1}


def test_the_checks_are_green_and_turn_red_when_numbers_disagree(client):
    room_id, host, _, ((fan, _),) = setup_room(client)
    window_id = open_window(client, room_id, host)
    call(client, window_id, fan, "yes")
    close(client, window_id, host)
    settle(client, window_id, host, "yes")
    _, tier_id = make_tier(capacity=10)
    buyer, _ = guest(client)
    pay(client, hold(client, tier_id, buyer, quantity=2).json()["id"], buyer)
    hold(client, tier_id, buyer, quantity=3)

    good = checks(client)

    (tier,) = good["tiers"]
    assert (tier["capacity"], tier["available"], tier["held"], tier["sold"], tier["ok"]) == (10, 5, 3, 2, True)
    assert good["rooms"] == {"checked": 1, "broken": 0, "rooms": [
        {"room": "Final", "leaderboard_total": 10, "ledger_total": 10, "ok": True}]}

    with get_engine().begin() as connection:  # break both on purpose, as a bug would
        connection.execute(text("update tiers set available = available - 1"))
        connection.execute(text("delete from room_members where role = 'fan'"))
    bad = checks(client)

    assert bad["tiers"][0]["ok"] is False
    assert bad["rooms"]["broken"] == 1 and bad["rooms"]["rooms"][0]["leaderboard_total"] == 0
