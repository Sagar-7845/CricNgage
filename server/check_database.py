"""Does this database connection do what the server needs? Run it against any DATABASE_URL:

    python check_database.py

It checks row locks and psycopg 3 prepared statements. It makes one scratch table called
_connection_check and drops it at the end; your own tables are not touched.
The connection string is never printed."""
import sys
from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError

from app.config import connect_args, database_url

ROUNDS = 30


def check_row_lock(engine) -> str:
    """While one connection holds a row lock, a second one must not get it."""
    lock = "select left_over from _connection_check where id = 1 for update"
    with engine.connect() as first, engine.connect() as second:
        first.execute(text(lock))
        try:
            second.execute(text(lock + " nowait"))
            raise AssertionError("two connections locked the same row")
        except DBAPIError:
            second.rollback()  # refused, as it should be
        first.commit()
        second.execute(text(lock + " nowait"))  # free again after the commit
        second.commit()
    return "a locked row stays locked until commit"


def check_no_overselling(engine) -> str:
    """20 buyers at once, 5 places: exactly 5 may win."""
    def buy(_):
        with engine.begin() as connection:
            connection.execute(text("select 1 from _connection_check where id = 1 for update"))
            return connection.execute(text(
                "update _connection_check set left_over = left_over - 1 where id = 1 and left_over >= 1")).rowcount

    with ThreadPoolExecutor(max_workers=20) as pool:
        won = sum(pool.map(buy, range(20)))
    if won != 5:
        raise AssertionError(f"{won} buyers won 5 places")
    return "20 buyers, 5 places, exactly 5 won"


def check_prepared(url: str, extra: dict) -> str:
    """Repeat one statement over many transactions on several connections at once.
    psycopg 3 prepares a statement after 5 runs; a pooler that cannot cope fails here."""
    engine = create_engine(url, pool_size=4, max_overflow=0, connect_args=extra)
    try:
        connections = [engine.connect() for _ in range(4)]
        for number in range(ROUNDS):
            for connection in connections:
                connection.execute(text("select cast(:n as int) + 1"), {"n": number}).scalar_one()
                connection.commit()
        for connection in connections:
            connection.close()
    finally:
        engine.dispose()
    return f"{ROUNDS * 4} repeated statements ran"


def main() -> int:
    url = database_url()
    pooled = "-pooler." in (make_url(url).host or "")
    print("Address type: " + ("pooled (-pooler)" if pooled else "direct (or local)"))
    engine = create_engine(url, pool_size=20, max_overflow=0, connect_args=connect_args())
    failures = 0

    def step(name, work):
        nonlocal failures
        try:
            print(f"PASS  {name}: {work()}")
        except Exception as error:
            failures += 1
            # the kind of error and its first line only, which hold no address or password
            reason = str(getattr(error, "orig", error)).splitlines()[0][:160]
            print(f"FAIL  {name}: {type(error).__name__}: {reason}")

    def ssl():
        with engine.connect() as connection:
            used = connection.connection.dbapi_connection.pgconn.ssl_in_use
        return "encrypted (SSL)" if used else "NOT encrypted (fine for a local database only)"

    try:
        step("connect", ssl)
        if failures:
            return 1
        with engine.begin() as connection:
            connection.execute(text("drop table if exists _connection_check"))
            connection.execute(text("create table _connection_check (id int primary key, left_over int not null)"))
            connection.execute(text("insert into _connection_check values (1, 5)"))
        try:
            step("row locks", lambda: check_row_lock(engine))
            step("no overselling", lambda: check_no_overselling(engine))
            step("server's settings", lambda: check_prepared(url, connect_args()))
            step("prepared statements left on", lambda: check_prepared(url, {"prepare_threshold": 5}))
        finally:
            with engine.begin() as connection:
                connection.execute(text("drop table if exists _connection_check"))
    finally:
        engine.dispose()
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
