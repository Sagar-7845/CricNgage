"""Live checks: do the numbers in the database still agree with each other right now?
Each check is a single SQL statement, so all its numbers come from the same instant."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Booking, Event, Hold, LedgerEntry, Room, RoomMember, Tier

ROOMS_SHOWN = 10


def member_entries():
    """Which ledger rows count on a room's leaderboard. The leaderboard endpoint uses this too."""
    return (LedgerEntry.user_id == RoomMember.user_id) & (LedgerEntry.room_id == RoomMember.room_id)


def tier_checks(session: Session) -> list[dict]:
    """For every tier: capacity = available + held + sold."""
    held = (select(func.coalesce(func.sum(Hold.quantity), 0))
            .where(Hold.tier_id == Tier.id, Hold.status == "active").scalar_subquery())
    sold = (select(func.coalesce(func.sum(Booking.quantity), 0))
            .where(Booking.tier_id == Tier.id).scalar_subquery())
    rows = session.execute(
        select(Event.name.label("event"), Tier.name.label("tier"), Tier.capacity, Tier.available,
               held.label("held"), sold.label("sold"))
        .join(Event, Event.id == Tier.event_id).order_by(Event.starts_at, Tier.price_per_person.desc())
    )
    return [{**row._asdict(), "ok": row.capacity == row.available + row.held + row.sold} for row in rows]


def room_checks(session: Session) -> dict:
    """For every room: what the leaderboard adds up to = everything in the room's ledger."""
    shown = (select(func.coalesce(func.sum(LedgerEntry.points), 0)).select_from(RoomMember)
             .join(LedgerEntry, member_entries()).where(RoomMember.room_id == Room.id).scalar_subquery())
    ledger = (select(func.coalesce(func.sum(LedgerEntry.points), 0))
              .where(LedgerEntry.room_id == Room.id).scalar_subquery())
    rows = [
        {"room": row.name, "leaderboard_total": row.leaderboard_total, "ledger_total": row.ledger_total,
         "ok": row.leaderboard_total == row.ledger_total}
        for row in session.execute(
            select(Room.name, shown.label("leaderboard_total"), ledger.label("ledger_total"))
            .order_by(Room.created_at.desc())
        )
    ]
    # every room is checked; show any broken ones first, then the newest
    broken = [r for r in rows if not r["ok"]]
    return {"checked": len(rows), "broken": len(broken),
            "rooms": (broken + [r for r in rows if r["ok"]])[:ROOMS_SHOWN]}
