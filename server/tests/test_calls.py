"""Submitting calls: parallel repeats, conflicts and the lock time."""
import time
from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_engine
from app.models import Call
from tests.helpers import all_at_once, call, close, open_window, setup_room


def stored_calls():
    with Session(get_engine()) as session:
        return session.scalar(select(func.count()).select_from(Call))


def test_100_parallel_identical_submissions_create_one_call(client):
    room_id, host, _, [(fan, _)] = setup_room(client)
    window_id = open_window(client, room_id, host)

    replies = all_at_once(client, 100, lambda _: call(client, window_id, fan, "yes", key="same-key"))

    assert [r.status_code for r in replies] == [201] * 100
    assert len({r.text for r in replies}) == 1  # every reply is exactly the same
    assert stored_calls() == 1
    print(f"\n100 parallel requests: {len(replies)} identical replies, {stored_calls()} call stored")


def test_parallel_different_keys_still_one_call(client):
    room_id, host, _, [(fan, _)] = setup_room(client)
    window_id = open_window(client, room_id, host)

    replies = all_at_once(client, 50, lambda n: call(client, window_id, fan, "yes", key=f"k{n}"))
    codes = [r.status_code for r in replies]

    assert sorted(codes) == [201] + [409] * 49
    assert stored_calls() == 1


def test_repeat_returns_same_result_and_changes_are_refused(client):
    room_id, host, _, [(fan, _)] = setup_room(client)
    window_id = open_window(client, room_id, host)
    first = call(client, window_id, fan, "yes", key="a")

    assert call(client, window_id, fan, "yes", key="a").json() == first.json()
    assert call(client, window_id, fan, "no", key="a").status_code == 409  # same key, new choice
    assert call(client, window_id, fan, "yes", key="b").status_code == 409  # a second call
    assert stored_calls() == 1


def test_a_late_call_is_refused(client):
    room_id, host, _, [(fan, _)] = setup_room(client)
    window_id = open_window(client, room_id, host, lock_seconds=1)
    time.sleep(1.3)  # go past the lock time

    reply = call(client, window_id, fan, "yes")

    assert reply.status_code == 423
    assert stored_calls() == 0


def test_a_call_after_the_host_closes_is_refused(client):
    room_id, host, _, [(fan, _)] = setup_room(client)
    window_id = open_window(client, room_id, host)
    assert close(client, window_id, host).status_code == 200

    assert call(client, window_id, fan, "yes").status_code == 423
    assert stored_calls() == 0


def test_retry_of_an_accepted_call_after_the_lock_gets_the_same_result(client):
    room_id, host, _, [(fan, _)] = setup_room(client)
    window_id = open_window(client, room_id, host)
    first = call(client, window_id, fan, "yes", key="a")
    close(client, window_id, host)

    again = call(client, window_id, fan, "yes", key="a")

    assert (again.status_code, again.json()) == (201, first.json())
    assert call(client, window_id, fan, "no", key="a").status_code == 409


def test_idempotency_key_header_is_required(client):
    room_id, host, _, [(fan, _)] = setup_room(client)
    window_id = open_window(client, room_id, host)

    reply = client.post(f"/windows/{window_id}/calls", json={"choice": "yes"}, headers=fan)

    assert reply.status_code == 422
    assert stored_calls() == 0


def test_a_burst_bigger_than_the_connection_pool_does_not_freeze(client):
    room_id, host, _, fans = setup_room(client, fans=60)
    window_id = open_window(client, room_id, host)
    jobs = [fans[n % 60][0] for n in range(600)]  # 60 users, each sending the same call 10 times

    start = time.time()
    with ThreadPoolExecutor(max_workers=200) as pool:
        codes = list(pool.map(lambda fan: call(client, window_id, fan, "yes", key="k").status_code, jobs))
    seconds = time.time() - start

    assert codes == [201] * 600
    assert stored_calls() == 60
    assert seconds < 25  # a frozen server would sit for 30 seconds and then fail
    print(f"\n600 requests, 200 at a time: {seconds:.1f}s, {stored_calls()} calls stored")
