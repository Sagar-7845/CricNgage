"""Small helpers, so each test reads like the story it checks."""
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor


def all_at_once(client, count, send):
    """Run send(0), send(1) ... send(count - 1) truly together. Connections are opened first,
    then every thread waits at a starting line, so the requests really do overlap."""
    with ThreadPoolExecutor(max_workers=count) as pool:
        list(pool.map(lambda _: client.get("/health"), range(count)))
        starting_line = threading.Barrier(count)

        def go(number):
            starting_line.wait()
            return send(number)

        return list(pool.map(go, range(count)))


def guest(client, name="Guest"):
    """A new user. Returns (headers that log them in, their id)."""
    r = client.post("/auth/guest", json={"name": name})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user_id"]


def make_room(client, host):
    r = client.post("/rooms", json={"name": "Final", "match_id": "ipl-1529276"}, headers=host)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def join(client, room_id, fan):
    r = client.post(f"/rooms/{room_id}/join", headers=fan)
    assert r.status_code == 200, r.text
    return r.json()


def setup_room(client, fans=1):
    """A room with a host and some fans. Returns (room id, host headers, host id, fans)."""
    host, host_id = guest(client, "Host")
    room_id = make_room(client, host)
    members = []
    for n in range(fans):
        headers, user_id = guest(client, f"Fan{n}")
        join(client, room_id, headers)
        members.append((headers, user_id))
    return room_id, host, host_id, members


def open_window(client, room_id, host, points=10, lock_seconds=60):
    r = client.post(f"/rooms/{room_id}/windows", headers=host,
                    json={"type": "next_over_wicket", "points": points, "lock_seconds": lock_seconds})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def call(client, window_id, who, choice, key=None):
    headers = {**who, "Idempotency-Key": key or str(uuid.uuid4())}
    return client.post(f"/windows/{window_id}/calls", json={"choice": choice}, headers=headers)


def close(client, window_id, host):
    return client.post(f"/windows/{window_id}/close", headers=host)


def settle(client, window_id, host, correct):
    return client.post(f"/windows/{window_id}/settle", json={"correct_choice": correct}, headers=host)
