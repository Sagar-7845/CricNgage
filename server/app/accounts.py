"""Accounts on top of guests: usernames, password hashing and protection against guessing.

- A password is hashed with argon2id (argon2-cffi) and only the hash is stored. Neither the
  password nor the hash is ever logged or sent back.
- A wrong username and a wrong password get the same answer, after the same work: an unknown
  username is checked against a dummy hash, so the time taken does not tell them apart either.
  argon2's own check compares in constant time.
- Failed sign-ins are counted in the database per username and per IP address. Reaching the limit
  locks that username or address for LOGIN_LOCK_MINUTES. Unknown usernames are counted the same
  way as real ones, so a lock does not reveal whether a username exists.
"""
import re

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import (LOGIN_LOCK_MINUTES, LOGIN_MAX_FAILURES_PER_IP, LOGIN_MAX_FAILURES_PER_USERNAME,
                        LOGIN_WINDOW_MINUTES)

USERNAME = re.compile(r"[A-Za-z0-9_]{3,20}")
PASSWORD_MIN = 8
PASSWORD_MAX = 128  # a cap, so nobody can make the server hash a megabyte

WRONG = "Wrong username or password"

# OWASP's recommended minimum for argon2id: 19 MiB of memory, 2 passes, 1 thread. It suits a small
# free server, where the library's larger defaults would make each sign-in slow.
hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
_DUMMY = hasher.hash("not a real password, only used to spend the same time")


def username_problem(username: str) -> str | None:
    if not USERNAME.fullmatch(username):
        return "A username is 3 to 20 letters, digits or underscores."
    return None


def password_problem(password: str) -> str | None:
    if len(password) < PASSWORD_MIN:
        return f"A password needs at least {PASSWORD_MIN} characters."
    if len(password) > PASSWORD_MAX:
        return f"A password can be at most {PASSWORD_MAX} characters."
    return None


def hash_password(password: str) -> str:
    return hasher.hash(password)


def password_matches(stored_hash: str | None, password: str) -> bool:
    """True only for a real hash that matches. With no hash, a dummy is checked, for equal time."""
    try:
        return hasher.verify(stored_hash or _DUMMY, password) and stored_hash is not None
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def limit_keys(username: str, ip: str) -> list[tuple[str, int]]:
    """The two counters a sign-in attempt touches, with the limit of each."""
    return [
        (f"user:{username.strip().lower()[:60]}", LOGIN_MAX_FAILURES_PER_USERNAME),
        (f"ip:{ip[:70]}", LOGIN_MAX_FAILURES_PER_IP),
    ]


def locked_minutes(session: Session, keys: list[tuple[str, int]]) -> int:
    """Minutes until the latest lock on these keys ends, or 0 if none is locked (database clock)."""
    seconds = session.execute(
        text("select max(extract(epoch from locked_until - now())) from login_failures "
             "where key = any(:keys) and locked_until > now()"),
        {"keys": [key for key, _ in keys]},
    ).scalar()
    return 0 if seconds is None else max(1, int(-(-float(seconds) // 60)))


def record_failure(session: Session, keys: list[tuple[str, int]]) -> None:
    """Count one failure on each key, in one statement each, so parallel attempts all count.
    A count older than the window starts again at 1. Reaching the limit sets the lock."""
    for key, limit in keys:
        failures = session.execute(
            text("""
                insert into login_failures as f (key, failures, window_start) values (:key, 1, now())
                on conflict (key) do update set
                  failures = case when f.window_start < now() - make_interval(mins => :window)
                                  then 1 else f.failures + 1 end,
                  window_start = case when f.window_start < now() - make_interval(mins => :window)
                                      then now() else f.window_start end
                returning failures
            """),
            {"key": key, "window": LOGIN_WINDOW_MINUTES},
        ).scalar_one()
        if failures >= limit:
            session.execute(
                text("update login_failures set locked_until = now() + make_interval(mins => :lock), "
                     "failures = 0, window_start = now() where key = :key"),
                {"key": key, "lock": LOGIN_LOCK_MINUTES},
            )


def clear_failures(session: Session, username: str) -> None:
    """A right password clears that username's count. The address's count is left to run out."""
    key = limit_keys(username, "")[0][0]
    session.execute(text("delete from login_failures where key = :key"), {"key": key})
