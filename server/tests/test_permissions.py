"""Login (401) and who may do what (403)."""
import os
from datetime import datetime, timedelta, timezone

import jwt
import pytest

from tests.helpers import call, close, guest, open_window, settle, setup_room


def token(user_id, secret, seconds):
    expires = datetime.now(timezone.utc) + timedelta(seconds=seconds)
    return "Bearer " + jwt.encode({"sub": user_id, "exp": expires}, secret, algorithm="HS256")


def test_a_fan_cannot_open_close_or_settle(client):
    room_id, host, _, [(fan, _)] = setup_room(client)
    window_id = open_window(client, room_id, host)

    opened = client.post(f"/rooms/{room_id}/windows", headers=fan,
                         json={"type": "x", "points": 1, "lock_seconds": 10})

    assert opened.status_code == 403
    assert close(client, window_id, fan).status_code == 403
    assert settle(client, window_id, fan, "yes").status_code == 403
    assert call(client, window_id, fan, "yes").status_code == 201  # nothing changed: still open


def test_an_outsider_cannot_call_or_read_the_leaderboard(client):
    room_id, host, _, _ = setup_room(client)
    window_id = open_window(client, room_id, host)
    outsider, _ = guest(client)

    assert call(client, window_id, outsider, "yes").status_code == 403
    assert client.get(f"/rooms/{room_id}/leaderboard", headers=outsider).status_code == 403


@pytest.mark.parametrize("make_header", [
    lambda user_id: None,
    lambda user_id: "Bearer not-a-token",
    lambda user_id: token(user_id, "someone-elses-secret-0123456789abcdef", 3600),
    lambda user_id: token(user_id, os.environ["JWT_SECRET"], -5),
], ids=["missing", "garbage", "wrong-secret", "expired"])
def test_a_bad_token_is_401(client, make_header):
    _, user_id = guest(client)
    header = make_header(user_id)

    reply = client.post("/rooms", json={"name": "x", "match_id": "m"},
                        headers={"Authorization": header} if header else {})

    assert reply.status_code == 401


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}
