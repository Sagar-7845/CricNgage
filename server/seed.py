"""Put 3 fictional events with 3 tiers each into the database (DATABASE_URL).

    python seed.py

It is a script, not an API, so nobody can create events over the web. Running it again adds nothing.
All teams, venues and prices are invented."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_engine
from app.models import Event, Tier

IST = timezone(timedelta(hours=5, minutes=30))

EVENTS = [
    ("Mumbai Mariners vs Delhi Dragons", "Harbour Stadium", datetime(2027, 4, 3, 19, 30, tzinfo=IST)),
    ("Chennai Comets vs Kolkata Krakens", "Lighthouse Oval", datetime(2027, 4, 10, 19, 30, tzinfo=IST)),
    ("Bengaluru Blazers vs Hyderabad Hawks", "Garden Park Arena", datetime(2027, 4, 17, 15, 30, tzinfo=IST)),
]

# name, places, price per person in paise (100 paise = 1 rupee), most per booking
TIERS = [
    ("Lounge", 40, 1_500_000, 6),
    ("Club", 120, 600_000, 8),
    ("General", 500, 150_000, 10),
]


def seed(session: Session) -> int:
    """Add the events that are not there yet. Returns how many were added."""
    added = 0
    for name, venue, starts_at in EVENTS:
        if session.scalar(select(Event).where(Event.name == name)):
            continue
        event = Event(name=name, venue=venue, starts_at=starts_at)
        session.add(event)
        session.flush()
        session.add_all(
            Tier(event_id=event.id, name=tier, capacity=places, available=places, next_seat=1,
                 price_per_person=price, max_per_booking=most)
            for tier, places, price, most in TIERS
        )
        added += 1
    session.commit()
    return added


if __name__ == "__main__":
    with Session(get_engine()) as session:
        print(f"added {seed(session)} events")
