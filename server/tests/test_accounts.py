"""Saving a guest as an account, signing in again, the sign-in lock, and the test database guard."""
import logging
import os
import subprocess
import sys

from sqlalchemy import text

from app.accounts import WRONG
from app.db import get_engine
from tests.guard import test_database_problem
from tests.helpers import call, close, guest, join, make_room, open_window, settle
from tests.test_tickets import booked

PASSWORD = "correct horse 42"
SERVER_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def save(client, who, username="sagar_7", password=PASSWORD):
    return client.post("/auth/account", json={"username": username, "password": password}, headers=who)


def sign_in(client, username="sagar_7", password=PASSWORD):
    return client.post("/auth/login", json={"username": username, "password": password})


def bearer(reply):
    return {"Authorization": f"Bearer {reply.json()['token']}"}


def guest_with_points_and_a_ticket(client):
    """A guest who has paid for 2 places and won 10 points in a room. Returns (headers, id, ticket)."""
    buyer, ticket = booked(client, "Sagar")
    me = client.get("/me", headers=buyer).json()
    host, _ = guest(client, "Host")
    room_id = make_room(client, host)
    join(client, room_id, buyer)
    window = open_window(client, room_id, host, points=10)
    assert call(client, window, buyer, "yes").status_code == 201
    close(client, window, host)
    settle(client, window, host, "yes")
    return buyer, me["user_id"], ticket


# ---- saving an account ----

def test_saving_a_guest_keeps_its_id_tickets_and_points(client):
    buyer, user_id, ticket = guest_with_points_and_a_ticket(client)
    saved = save(client, buyer)
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert (body["user_id"], body["username"], body["points"], body["tickets"]) == (user_id, "sagar_7", 10, 1)
    # the same login goes on working, with the same tickets
    mine = client.get("/tickets/me", headers=buyer).json()
    assert [row["ticket"]["reference"] for row in mine] == [ticket["reference"]]


def test_signing_in_on_a_clean_browser_restores_everything(client):
    buyer, user_id, ticket = guest_with_points_and_a_ticket(client)
    save(client, buyer)
    reply = sign_in(client)  # no token at all: a new browser
    assert reply.status_code == 200, reply.text
    assert (reply.json()["user_id"], reply.json()["name"], reply.json()["username"]) == (user_id, "Sagar", "sagar_7")
    again = bearer(reply)
    me = client.get("/me", headers=again).json()
    assert (me["user_id"], me["points"], me["tickets"]) == (user_id, 10, 1)
    rows = client.get("/tickets/me", headers=again).json()
    assert rows[0]["status"] == "paid" and rows[0]["ticket"]["reference"] == ticket["reference"]


def test_usernames_are_matched_ignoring_case(client):
    who, _ = guest(client)
    save(client, who, "Sagar_7")
    assert sign_in(client, "sAGAR_7").status_code == 200


def test_a_username_in_another_case_is_refused(client):
    first, _ = guest(client)
    second, _ = guest(client)
    assert save(client, first, "Sagar").status_code == 200
    taken = save(client, second, "sAGAR")
    assert (taken.status_code, taken.json()["detail"]) == (409, "That username is taken. Try another.")
    assert client.get("/me", headers=second).json()["username"] is None


def test_username_and_password_rules(client):
    who, _ = guest(client)
    for username in ["ab", "a" * 21, "has space", "dash-ed", "émile"]:
        assert save(client, who, username).status_code == 422, username
    assert save(client, who, "fine_name", "seven77").status_code == 422
    assert save(client, who, "fine_name", "eight888").status_code == 200


def test_an_account_cannot_be_saved_twice(client):
    who, _ = guest(client)
    save(client, who)
    again = save(client, who, "other_name")
    assert again.status_code == 409
    assert client.get("/me", headers=who).json()["username"] == "sagar_7"


def test_saving_needs_a_login(client):
    assert client.post("/auth/account", json={"username": "abc", "password": PASSWORD}).status_code == 401


# ---- signing in ----

def test_a_wrong_password_and_an_unknown_username_get_the_same_answer(client):
    who, _ = guest(client)
    save(client, who)
    wrong_password = sign_in(client, "sagar_7", "not the password")
    unknown_user = sign_in(client, "nobody_here", PASSWORD)
    guest_name = sign_in(client, "Guest", PASSWORD)  # a guest has no password at all
    answers = {(r.status_code, r.content) for r in (wrong_password, unknown_user, guest_name)}
    assert answers == {(401, f'{{"detail":"{WRONG}"}}'.encode())}


def test_five_failures_lock_the_username_then_it_unlocks(client):
    who, _ = guest(client)
    save(client, who)
    for _ in range(5):
        assert sign_in(client, password="wrong password").status_code == 401
    locked = sign_in(client)  # even the right password is refused while locked
    assert locked.status_code == 429 and "Try again in 15 minutes" in locked.json()["detail"]
    # 15 minutes pass (by the database clock, which decides)
    with get_engine().begin() as connection:
        connection.execute(text("update login_failures set locked_until = now() - interval '1 second'"))
    assert sign_in(client).status_code == 200


def test_an_unknown_username_locks_the_same_way(client):
    for _ in range(5):
        sign_in(client, "ghost_user", "whatever123")
    assert sign_in(client, "ghost_user", "whatever123").status_code == 429


def test_the_lock_counts_one_address_across_usernames(client):
    # 20 failures from one address, spread over usernames that never reach their own limit
    for n in range(20):
        sign_in(client, f"user_{n % 5}_{n // 5}", "wrong password")
    who, _ = guest(client)
    save(client, who)
    assert sign_in(client).status_code == 429


def test_a_right_password_clears_the_username_count(client):
    who, _ = guest(client)
    save(client, who)
    for _ in range(4):
        sign_in(client, password="wrong password")
    assert sign_in(client).status_code == 200
    for _ in range(4):
        sign_in(client, password="wrong password")
    assert sign_in(client).status_code == 200  # 4 + 4 failures, but the count started again


def test_failure_counts_are_kept_in_the_database(client):
    sign_in(client, "Counted_User", "wrong password")
    with get_engine().connect() as connection:
        rows = dict(connection.execute(text("select key, failures from login_failures")).all())
    assert rows["user:counted_user"] == 1
    assert any(key.startswith("ip:") for key in rows)


# ---- passwords never leave the server ----

def test_no_response_or_log_contains_the_password_or_its_hash(client, caplog):
    caplog.set_level(logging.DEBUG)
    who, _ = guest(client)
    replies = [
        save(client, who, "secret_keeper", "short"),  # refused: too short
        save(client, who, "secret_keeper", "x" * 1001),  # refused by the body's own limit
        save(client, who, "secret_keeper", PASSWORD),
        client.get("/me", headers=who),
        sign_in(client, "secret_keeper", PASSWORD),
        sign_in(client, "secret_keeper", "wrong but long"),
        client.post("/auth/login", json={"username": "secret_keeper"}),  # no password: 422
    ]
    with get_engine().connect() as connection:
        stored = connection.execute(text("select password_hash from users where username = 'secret_keeper'")).scalar_one()
    assert stored.startswith("$argon2id$") and PASSWORD not in stored
    for reply in replies:
        for secret in (PASSWORD, "short", "x" * 1001, "wrong but long", stored, "$argon2"):
            assert secret not in reply.text, reply.request.url
    logged = "\n".join(record.getMessage() for record in caplog.records)
    for secret in (PASSWORD, "wrong but long", stored, "$argon2"):
        assert secret not in logged


# ---- the test database guard ----

def test_the_guard_allows_only_a_local_database():
    assert test_database_problem("postgresql+psycopg://u:p@127.0.0.1:5433/cricngage_test") is None
    assert test_database_problem("postgresql://u:p@localhost/cricngage_test") is None
    for remote in ["postgresql://u:p@ep-cool-1234.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
                   "postgresql://u:p@10.0.0.5/db", "postgresql://u:p@db.example.com/db", "", "not a url"]:
        assert test_database_problem(remote), remote


def test_pytest_refuses_a_remote_test_database_before_connecting():
    secret = "fake-password-xyz"
    env = {**os.environ, "TEST_DATABASE_URL": f"postgresql://u:{secret}@ep-fake-0000.aws.neon.tech/neondb"}
    run = subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", "tests/test_accounts.py"],
                         cwd=SERVER_DIR, env=env, capture_output=True, text=True, timeout=60)
    output = run.stdout + run.stderr
    assert run.returncode != 0
    assert "Refusing to run" in output and "127.0.0.1" in output
    assert secret not in output and "neon.tech" not in output  # the address is never printed
