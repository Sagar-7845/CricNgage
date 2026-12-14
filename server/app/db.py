"""One database engine for the whole app, and one session for each request."""
import asyncio
from functools import lru_cache

from fastapi import Depends
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import connect_args, database_url, pool_size

# the most database connections this server opens (DB_POOL_SIZE)
CONNECTIONS = pool_size()

# one "ticket" for each connection
tickets = asyncio.Semaphore(CONNECTIONS)


@lru_cache  # build the engine once, on first use
def get_engine():
    # a pool keeps connections open and reuses them; pre_ping drops dead ones
    # pool_recycle replaces a connection after 5 minutes, before the other side drops it
    return create_engine(database_url(), pool_size=CONNECTIONS, max_overflow=0, pool_pre_ping=True,
                         pool_recycle=300, connect_args=connect_args())


async def wait_for_turn():
    """A request waits here until a connection is sure to be free for it.
    Waiting here uses no thread. Without this, a burst of requests can freeze the server:
    every thread waits for a connection, while the requests holding connections wait for a thread."""
    async with tickets:
        yield


def get_session(_turn=Depends(wait_for_turn)):
    """FastAPI gives each request its own session and closes it afterwards.
    Nothing is saved unless the route calls commit()."""
    with Session(get_engine()) as session:
        yield session
