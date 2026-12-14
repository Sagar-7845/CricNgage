"""The concurrency lab: many buyers rush a small pretend tier at the same moment.
The lab has its own event and tier. Real inventory is never touched, and buyers never see it."""
import asyncio
import time
import uuid
from datetime import datetime, timezone

from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db import CONNECTIONS, get_engine, tickets
from app.holds import Refused, place_hold
from app.inventory import LAB_EVENT_ID, LAB_TIER_ID
from app.models import Event, Hold, Tier, User

LAB_CAPACITY = 50

running = asyncio.Lock()  # one run at a time, or a reset would spoil a run in progress


def buyer_id(number: int) -> uuid.UUID:
    """The same pretend buyers every run, so runs do not fill the users table."""
    return uuid.uuid5(LAB_EVENT_ID, f"buyer-{number}")


def reset(attempts: int) -> None:
    """Make sure the lab tier and its buyers exist, then empty the tier."""
    with Session(get_engine()) as session:
        session.execute(insert(Event).values(
            id=LAB_EVENT_ID, name="Concurrency lab", venue="Inside the server",
            starts_at=datetime(2000, 1, 1, tzinfo=timezone.utc),
        ).on_conflict_do_nothing())
        session.execute(insert(Tier).values(
            id=LAB_TIER_ID, event_id=LAB_EVENT_ID, name="Lab seats", capacity=LAB_CAPACITY,
            available=LAB_CAPACITY, next_seat=1, price_per_person=100, max_per_booking=1,
        ).on_conflict_do_nothing())
        session.execute(insert(User).values(
            [{"id": buyer_id(n), "name": "Lab buyer"} for n in range(attempts)]
        ).on_conflict_do_nothing())
        tier = session.get(Tier, LAB_TIER_ID, with_for_update=True)
        session.execute(delete(Hold).where(Hold.tier_id == LAB_TIER_ID))  # lab holds are never paid
        tier.available = LAB_CAPACITY
        session.commit()


def one_attempt(number: int, run: str) -> str:
    with Session(get_engine()) as session:
        try:
            place_hold(session, LAB_TIER_ID, buyer_id(number), 1, f"lab-{run}-{number}")
            return "won"
        except Refused as refusal:
            return "conflict" if refusal.status == 409 else "error"
        except Exception:  # a database error: count it, do not stop the run
            return "error"


async def in_turn(work, *args):
    """Run one piece of database work, queuing for a connection exactly like a real request."""
    async with tickets:
        return await asyncio.to_thread(work, *args)


def places_left() -> int:
    with Session(get_engine()) as session:
        return session.get(Tier, LAB_TIER_ID).available


async def run_lab(attempts: int) -> dict:
    async with running:
        await in_turn(reset, attempts)
        run = uuid.uuid4().hex[:8]
        started = time.perf_counter()
        results = await asyncio.gather(*(in_turn(one_attempt, n, run) for n in range(attempts)))
        took = time.perf_counter() - started
        left = await in_turn(places_left)
    return {
        "attempts": attempts,
        "capacity": LAB_CAPACITY,
        "winners": results.count("won"),
        "conflicts": results.count("conflict"),
        "errors": results.count("error"),
        "places_left": left,
        "milliseconds": round(took * 1000),
        "at_once": min(CONNECTIONS, attempts),  # how many can be inside the database at one moment
    }
