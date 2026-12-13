"""Paying points once, totals that match the ledger, and the append-only ball log."""
import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.db import get_engine
from app.models import BallEvent, LedgerEntry
from tests.helpers import all_at_once, call, close, open_window, settle, setup_room


def ledger_totals():
    with Session(get_engine()) as session:
        rows = session.execute(select(LedgerEntry.user_id, func.sum(LedgerEntry.points)).group_by(LedgerEntry.user_id))
        return {str(user_id): total for user_id, total in rows}


def test_settling_twice_gives_points_once(client):
    room_id, host, _, [(right, right_id), (wrong, _)] = setup_room(client, fans=2)
    window_id = open_window(client, room_id, host, points=15)
    call(client, window_id, right, "yes")
    call(client, window_id, wrong, "no")
    close(client, window_id, host)

    first = settle(client, window_id, host, "yes")
    second = settle(client, window_id, host, "yes")
    changed = settle(client, window_id, host, "no")  # a different answer later does nothing

    assert first.status_code == 200 and first.json()["winners"] == 1
    assert second.json() == first.json()
    assert changed.json() == first.json()
    assert ledger_totals() == {right_id: 15}


def test_parallel_settles_give_points_once(client):
    room_id, host, _, [(fan, fan_id)] = setup_room(client)
    window_id = open_window(client, room_id, host, points=15)
    call(client, window_id, fan, "yes")
    close(client, window_id, host)

    replies = all_at_once(client, 20, lambda _: settle(client, window_id, host, "yes"))

    assert [r.status_code for r in replies] == [200] * 20
    assert ledger_totals() == {fan_id: 15}


def test_cannot_settle_while_the_window_is_open(client):
    room_id, host, _, [(fan, _)] = setup_room(client)
    window_id = open_window(client, room_id, host)
    call(client, window_id, fan, "yes")

    assert settle(client, window_id, host, "yes").status_code == 409
    assert ledger_totals() == {}


def test_leaderboard_totals_equal_the_ledger(client):
    room_id, host, host_id, fans = setup_room(client, fans=3)
    # three windows, so each fan ends with a different total
    for points, answers in [(10, ["yes", "yes", "yes"]), (20, ["yes", "yes", "no"]), (30, ["yes", "no", "no"])]:
        window_id = open_window(client, room_id, host, points=points)
        for (headers, _), answer in zip(fans, answers):
            call(client, window_id, headers, answer)
        close(client, window_id, host)
        settle(client, window_id, host, "yes")

    board = client.get(f"/rooms/{room_id}/leaderboard", headers=host).json()

    totals = ledger_totals()
    assert {row["user_id"]: row["points"] for row in board} == {host_id: 0, **totals}
    assert sum(row["points"] for row in board) == sum(totals.values()) == 100
    assert [row["points"] for row in board] == [60, 30, 10, 0]
    assert [row["rank"] for row in board] == [1, 2, 3, 4]
    print("\nleaderboard:", [(row["name"], row["points"]) for row in board], "ledger sum:", sum(totals.values()))


def test_ball_events_are_unique_and_append_only(client):
    with Session(get_engine()) as session:
        session.add(BallEvent(match_id="m", seq=1, payload={"runs": 4}))
        session.commit()

        session.add(BallEvent(match_id="m", seq=1, payload={"runs": 6}))
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

        for statement in ("update ball_events set seq = 2", "delete from ball_events"):
            with pytest.raises(DBAPIError, match="append-only"):
                session.execute(text(statement))
            session.rollback()
