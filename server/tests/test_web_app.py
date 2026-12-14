"""What the web app relies on: CORS, staying logged in, rooms and the ticket details."""
import uuid

import jwt

from app.config import SESSION_HOURS, jwt_secret
from tests.helpers import call, close, guest, join, make_room, settle


def preflight(client, origin):
    """What a browser asks before it sends a request from another address."""
    return client.options("/events", headers={
        "Origin": origin,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization,idempotency-key",
    })


def test_cors_allows_localhost_and_the_listed_site_only(client):
    for origin in ["http://localhost:5173", "http://127.0.0.1:4173", "https://cricngage.example"]:
        r = preflight(client, origin)
        assert r.status_code == 200, origin
        assert r.headers["access-control-allow-origin"] == origin
    for origin in ["https://evil.example", "http://localhost.evil.example", "https://cricngage.example.evil.io"]:
        r = preflight(client, origin)
        assert "access-control-allow-origin" not in r.headers, origin


def test_refresh_keeps_the_same_user(client):
    first = client.post("/auth/guest", json={"name": "Ria"}).json()
    r = client.post("/auth/refresh", headers={"Authorization": f"Bearer {first['token']}"})
    assert r.status_code == 200
    assert r.json()["user_id"] == first["user_id"]


def test_refresh_needs_a_working_token_and_stops_after_a_day(client):
    assert client.post("/auth/refresh").status_code == 401
    user_id = client.post("/auth/guest").json()["user_id"]
    old = jwt.encode({"sub": user_id, "exp": 9999999999, "born": 1000}, jwt_secret(), algorithm="HS256")
    assert SESSION_HOURS == 24
    assert client.post("/auth/refresh", headers={"Authorization": f"Bearer {old}"}).status_code == 401


def open_question(client, room_id, host, ref="next:1-1:wicket", choice_points=None):
    return client.post(f"/rooms/{room_id}/windows", headers=host, json={
        "type": "next_over_wicket", "lock_seconds": 60, "ref": ref,
        "choice_points": choice_points or {"yes": 33, "no": 14},
    })


def test_each_answer_has_its_own_points_and_the_board_names_the_player(client):
    host, _ = guest(client, "Host")
    r = client.post("/rooms", json={"name": "ABC123", "match_id": "m", "player_ref": "p-host"}, headers=host)
    room_id = r.json()["id"]
    fan, fan_id = guest(client, "Fan")
    assert client.post(f"/rooms/{room_id}/join", json={"player_ref": "p-fan"}, headers=fan).status_code == 200

    window = open_question(client, room_id, host).json()
    assert window["points"] == 33
    assert open_question(client, room_id, host).json()["id"] == window["id"]  # opening twice opens once
    assert call(client, window["id"], fan, "maybe").status_code == 422
    assert call(client, window["id"], host, "yes").status_code == 201
    assert call(client, window["id"], fan, "no").status_code == 201

    # while the window is open nobody can see what others picked
    [seen] = client.get(f"/rooms/{room_id}/windows", headers=fan).json()
    assert (seen["my_choice"], seen["locked"], seen["choice_counts"]) == ("no", False, None)

    close(client, window["id"], host)
    [seen] = client.get(f"/rooms/{room_id}/windows", headers=fan).json()
    assert (seen["locked"], seen["choice_counts"]) == (True, {"yes": 1, "no": 1})

    assert settle(client, window["id"], host, "maybe").status_code == 422
    assert settle(client, window["id"], host, "no").status_code == 200
    board = client.get(f"/rooms/{room_id}/leaderboard", headers=host).json()
    assert [(row["player_ref"], row["points"], row["by_type"]) for row in board] == [
        ("p-fan", 14, {"next_over_wicket": 14}),
        ("p-host", 0, {}),
    ]


def test_only_members_see_the_questions(client):
    host, _ = guest(client, "Host")
    room_id = make_room(client, host)
    stranger, _ = guest(client, "Stranger")
    assert client.get(f"/rooms/{room_id}/windows", headers=stranger).status_code == 403
    join(client, room_id, stranger)
    assert client.get(f"/rooms/{room_id}/windows", headers=stranger).json() == []


def test_a_window_needs_points_of_some_kind(client):
    host, _ = guest(client, "Host")
    room_id = make_room(client, host)
    for body in [{"type": "t", "lock_seconds": 5}, {"type": "t", "lock_seconds": 5, "choice_points": {"yes": 5, "no": 0}}]:
        assert client.post(f"/rooms/{room_id}/windows", json=body, headers=host).status_code == 422


def test_the_ticket_says_what_was_booked(client):
    from sqlalchemy.orm import Session

    from app.db import get_engine
    from seed import seed

    with Session(get_engine()) as session:
        seed(session)
    buyer, _ = guest(client, "Buyer")
    event = client.get("/events", headers=buyer).json()[0]
    tier = client.get(f"/events/{event['id']}/tiers", headers=buyer).json()[0]
    hold = client.post(f"/tiers/{tier['id']}/holds", json={"quantity": 2},
                       headers={**buyer, "Idempotency-Key": str(uuid.uuid4())}).json()
    ticket = client.post(f"/holds/{hold['id']}/pay", headers=buyer).json()
    assert (ticket["event_name"], ticket["venue"], ticket["tier_name"]) == (event["name"], event["venue"], tier["name"])
    assert ticket["seats"] == [1, 2]
