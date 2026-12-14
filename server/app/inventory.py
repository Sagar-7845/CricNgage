"""The counting rules for places in a tier.

The one rule that must always be true:   capacity = available + active holds + sold

Every change to a tier's counts locks the tier's row FIRST. So changes to one tier happen one
at a time, and because everyone locks in the same order, two requests cannot deadlock."""
import asyncio
import logging
import uuid

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.config import sweep_seconds
from app.counters import EXPIRED_HOLDS, bump
from app.db import get_engine, tickets
from app.models import Hold, Tier

log = logging.getLogger(__name__)

# the concurrency lab's own event and tier (see app/lab.py): fixed ids, never shown to buyers
LAB_EVENT_ID = uuid.UUID("1ab00000-0000-4000-8000-000000000001")
LAB_TIER_ID = uuid.UUID("1ab00000-0000-4000-8000-000000000002")

# Is there any hold the sweep might still have to release? While there is none, the sweep does
# not touch the database, so a free database that sleeps when idle is allowed to sleep.
_may_have_holds = True  # unknown when the server starts: look once


def watch_for_expiry() -> None:
    global _may_have_holds
    _may_have_holds = True


def lock_tier(session: Session, tier_id: uuid.UUID) -> Tier:
    """Read a tier and lock its row until this transaction ends."""
    query = select(Tier).where(Tier.id == tier_id).with_for_update()
    tier = session.scalar(query.execution_options(populate_existing=True))  # fresh values, not cached ones
    if tier is None:
        raise HTTPException(404, "Tier not found")
    return tier


def has_expired():
    """True for an active hold whose time is up, by the database's clock."""
    return (Hold.status == "active") & (Hold.expires_at <= func.clock_timestamp())


def release_expired(session: Session, tier: Tier) -> None:
    """Mark this tier's out-of-time holds as expired and give their places back.
    The caller must already hold the tier's lock."""
    freed = session.scalars(
        update(Hold).where(Hold.tier_id == tier.id, has_expired()).values(status="expired")
        .returning(Hold.quantity).execution_options(synchronize_session=False)
    ).all()
    if freed:
        tier.available += sum(freed)
        if tier.id != LAB_TIER_ID:
            bump(session, EXPIRED_HOLDS, len(freed))
        session.flush()


def sweep(session: Session, event_id: uuid.UUID | None = None) -> None:
    """Release expired holds in every tier that has some (or only one event's tiers).
    One short transaction per tier."""
    query = select(Hold.tier_id).join(Tier, Tier.id == Hold.tier_id).where(has_expired()).distinct()
    if event_id is not None:
        query = query.where(Tier.event_id == event_id)
    for tier_id in session.scalars(query).all():
        release_expired(session, lock_tier(session, tier_id))
        session.commit()


def sweep_once() -> None:
    global _may_have_holds
    _may_have_holds = False  # set again below, or by a hold made while we work
    try:
        with Session(get_engine()) as session:
            sweep(session)
            if session.scalar(select(Hold.id).where(Hold.status == "active").limit(1)):
                watch_for_expiry()
    except Exception:
        watch_for_expiry()  # we could not look: try again next time
        raise


async def sweep_forever() -> None:
    """Runs in the background while the server is up, so places come back even if nobody reads."""
    waited = 0.0
    while True:
        await asyncio.sleep(0.5)
        waited += 0.5
        if waited < sweep_seconds() or not _may_have_holds:
            continue
        waited = 0.0
        try:
            async with tickets:  # the sweep uses a database connection, so it queues like a request
                await asyncio.to_thread(sweep_once)
        except Exception as error:  # never let one failure stop the sweeping
            log.warning("sweep failed (%s), will try again", type(error).__name__)
