"""The host can pass the role on before leaving, so the room's questions keep being scored."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_engine
from app.models import RoomMember
from tests.helpers import all_at_once, call, close, guest, make_room, open_window, settle


def room_with(client, *refs):
    """A room with a host ("h") and one fan for each id the web app would use."""
    host, _ = guest(client, "Host")
    room_id = make_room(client, host)
    fans = []
    for ref in refs:
        fan, _ = guest(client, ref)
        client.post(f"/rooms/{room_id}/join", json={"player_ref": ref}, headers=fan)
        fans.append(fan)
    return room_id, host, fans


def hand_over(client, room_id, who, player_ref):
    return client.post(f"/rooms/{room_id}/host", json={"player_ref": player_ref}, headers=who)


def hosts(client, room_id, who):
    return [row["name"] for row in client.get(f"/rooms/{room_id}/leaderboard", headers=who).json()
            if row["role"] == "host"]


def test_the_new_host_can_settle_and_the_old_one_cannot(client):
    room_id, host, (ann, bob) = room_with(client, "ann", "bob")
    window_id = open_window(client, room_id, host)
    call(client, window_id, bob, "yes")

    assert hand_over(client, room_id, host, "ann").status_code == 200

    assert hosts(client, room_id, bob) == ["ann"]
    assert close(client, window_id, host).status_code == 403
    assert hand_over(client, room_id, host, "bob").status_code == 403  # no taking it back
    assert close(client, window_id, ann).status_code == 200
    assert settle(client, window_id, ann, "yes").json()["winners"] == 1


def test_only_the_current_host_can_hand_over(client):
    room_id, _, (ann, _bob) = room_with(client, "ann", "bob")
    stranger, _ = guest(client)

    assert hand_over(client, room_id, ann, "bob").status_code == 403
    assert hand_over(client, room_id, stranger, "bob").status_code == 403
    assert hand_over(client, room_id, {}, "bob").status_code == 401
    assert hosts(client, room_id, ann) == ["Host"]


def test_the_next_host_must_be_in_the_room(client):
    room_id, host, _ = room_with(client, "ann")

    assert hand_over(client, room_id, host, "nobody").status_code == 404
    assert hosts(client, room_id, host) == ["Host"]


def test_two_hand_overs_at_once_leave_exactly_one_host(client):
    room_id, host, _ = room_with(client, "ann", "bob")

    replies = all_at_once(client, 10, lambda n: hand_over(client, room_id, host, ["ann", "bob"][n % 2]))

    assert sorted(r.status_code for r in replies) == [200] + [403] * 9
    with Session(get_engine()) as session:
        assert session.scalar(select(func.count()).select_from(RoomMember).where(RoomMember.role == "host")) == 1
