"""The tests empty every table, so they must only ever run against a database on this computer.

This is checked before anything connects. It never prints the address, which may hold a password.
"""
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

LOCAL_HOSTS = ("127.0.0.1", "localhost")


def test_database_problem(url: str) -> str | None:
    """None when `url` is a database on this computer, otherwise why the tests must not run."""
    if not url:
        return "Set TEST_DATABASE_URL to run the tests (load server/.env first)."
    try:
        host = make_url(url).host
    except ArgumentError:
        return "TEST_DATABASE_URL is not a database address."
    if host not in LOCAL_HOSTS:
        return ("Refusing to run: TEST_DATABASE_URL is not on this computer (its host must be 127.0.0.1 "
                "or localhost). The tests empty every table, so they never run against Neon or any "
                "other remote database. Load server/.env in this terminal and try again.")
    return None


test_database_problem.__test__ = False  # its name starts with "test", but it is not a test
