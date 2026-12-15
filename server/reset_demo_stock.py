"""Give the Experiences tiers fresh stock for a demo, keeping every user and account.

    python reset_demo_stock.py --dry-run     # only shows what would change
    python reset_demo_stock.py               # shows it, asks you to type RESET, then does it

DATABASE_URL comes from this terminal's environment only, and is never printed.

Removed, in one transaction: every booking seat, booking and hold (the Experiences feature and the
concurrency lab's holds), and the Under the hood counters. Every tier then gets its starting
capacity back from seed.py (the lab tier from app/lab.py): available = capacity, next seat 1.

Kept: users and accounts, rooms, room members, call windows, calls, the points ledger, ball events,
login failures, events and tiers themselves, and Alembic's version table.
Running it twice is safe: the second run finds nothing to remove."""
import argparse
import sys

from sqlalchemy import delete, func, select, update
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.checks import tier_checks
from app.config import database_url
from app.db import get_engine
from app.inventory import LAB_TIER_ID
from app.lab import LAB_CAPACITY
from app.models import Booking, BookingSeat, Counter, Event, Hold, Tier
from seed import EVENTS, TIERS

CONFIRM = "RESET"
SEED_CAPACITY = {(event, tier): places for event, _, _ in EVENTS for tier, places, _, _ in TIERS}


def where_is_the_database() -> str:
    """Which kind of database this is, without printing the address."""
    host = make_url(database_url()).host or ""
    if host in ("127.0.0.1", "localhost"):
        return "a database on this computer"
    return "a Neon database (neon.tech)" if host.endswith(".neon.tech") else "a remote database"


def to_remove(session: Session) -> dict[str, int]:
    count = lambda model: session.scalar(select(func.count()).select_from(model))  # noqa: E731
    return {"booking seats": count(BookingSeat), "bookings": count(Booking), "holds": count(Hold),
            "counters": count(Counter)}


def starting_capacity(session: Session) -> dict:
    """tier id -> (event, tier, capacity to restore). A tier seed.py does not know keeps its own."""
    rows = session.execute(select(Tier.id, Event.name, Tier.name, Tier.capacity).join(Event, Event.id == Tier.event_id))
    plan = {}
    for tier_id, event, tier, capacity in rows:
        if tier_id == LAB_TIER_ID:
            plan[tier_id] = (event, tier, LAB_CAPACITY)
        else:
            plan[tier_id] = (event, tier, SEED_CAPACITY.get((event, tier), capacity))
    return plan


def print_tiers(rows: list[dict], restore: dict | None = None) -> None:
    """One line per tier. With `restore`, also the capacity each tier would get back."""
    extra = f" {'reset to':>8}" if restore else ""
    print(f"  {'event':36} {'tier':10} {'capacity':>8} {'available':>9} {'held':>5} {'sold':>5}{extra}  check")
    for r in rows:
        back = f" {restore[(r['event'], r['tier'])]:>8}" if restore else ""
        print(f"  {r['event'][:36]:36} {r['tier'][:10]:10} {r['capacity']:>8} {r['available']:>9} "
              f"{r['held']:>5} {r['sold']:>5}{back}  {'ok' if r['ok'] else 'DOES NOT ADD UP'}")


def reset(session: Session) -> dict[str, int]:
    """Everything in one transaction: all of it happens, or none of it."""
    # lock every tier first, in a fixed order, the same rows a booking locks: a hold or payment
    # arriving now waits for this to finish, and then sees the fresh stock
    session.execute(select(Tier.id).order_by(Tier.id).with_for_update())
    plan = starting_capacity(session)
    removed = {
        # children before parents: seats point at bookings, bookings point at holds
        "booking seats": session.execute(delete(BookingSeat)).rowcount,
        "bookings": session.execute(delete(Booking)).rowcount,
        "holds": session.execute(delete(Hold)).rowcount,
        "counters": session.execute(delete(Counter)).rowcount,
    }
    for tier_id, (_, _, capacity) in plan.items():
        session.execute(update(Tier).where(Tier.id == tier_id)
                        .values(capacity=capacity, available=capacity, next_seat=1))
    session.commit()
    return removed


def main(argv: list[str], ask=input) -> int:
    parser = argparse.ArgumentParser(description="Fresh Experiences stock for a demo; users and accounts are kept.")
    parser.add_argument("--dry-run", action="store_true", help="show what would change, change nothing")
    args = parser.parse_args(argv)
    try:
        where = where_is_the_database()
    except RuntimeError as error:  # names the missing variable, never a value
        print(f"{error}. Set it in this terminal first (see DEPLOY.md).")
        return 2

    with Session(get_engine()) as session:
        print(f"Database: {where}.")
        print("Would remove (users, accounts, rooms, calls, points and login failures are kept):")
        for name, n in to_remove(session).items():
            print(f"  {name}: {n}")
        print("Stock now:")
        restore = {(event, tier): capacity for event, tier, capacity in starting_capacity(session).values()}
        print_tiers(tier_checks(session), restore)
        session.rollback()  # nothing above changed anything; end the read

        if args.dry_run:
            print("Dry run: nothing was changed.")
            return 0
        typed = ask(f"Type {CONFIRM} to remove these rows and restore the stock: ").strip()
        if typed != CONFIRM:
            print("Not confirmed: nothing was changed.")
            return 1

        removed = reset(session)
        print("Removed: " + ", ".join(f"{n} {name}" for name, n in removed.items()))
        print("Stock after:")
        rows = tier_checks(session)
        print_tiers(rows)
        if not all(r["ok"] for r in rows):
            print("A tier does not add up: capacity should equal available + held + sold.")
            return 1
        print("Every tier adds up: capacity = available + held + sold.")
        return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
