"""Tickets: check one from its QR code, find one from another device, and list your own.

Nothing here changes a hold or a booking: these routes only read.
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import current_user
from app.db import get_session
from app.models import Booking, BookingSeat, Event, Hold, Tier, User
from app.routes.booking import booking_out
from app.schemas import BookingOut, FindIn, TicketCheck, TicketRow
from app.tickets import clean_reference, same_name

# no login: the QR code is scanned by someone else's phone, and "Find my booking" may be a new device
public = APIRouter()
# your own list needs your login
mine = APIRouter(dependencies=[Depends(current_user)])

NOT_FOUND = "Not found"  # the same answer for every miss, so a reply never hints at what was wrong


def by_reference(session: Session, typed: str) -> Booking | None:
    return session.scalar(select(Booking).where(Booking.reference == clean_reference(typed)))


@public.get("/tickets/verify/{reference}", response_model=TicketCheck)
def verify(reference: str, session: Session = Depends(get_session)):
    """What the QR code opens. Shows the event, tier and seats, and whether it is paid.
    Never the guest's name, the price or anything about other bookings."""
    booking = by_reference(session, reference)
    if booking is None:
        raise HTTPException(404, NOT_FOUND)
    tier = session.get(Tier, booking.tier_id)
    event = session.get(Event, tier.event_id)
    seats = session.scalars(
        select(BookingSeat.seat_no).where(BookingSeat.booking_id == booking.id).order_by(BookingSeat.seat_no)
    ).all()
    return TicketCheck(
        reference=booking.reference, event_name=event.name, venue=event.venue, starts_at=event.starts_at,
        tier_name=tier.name, seats=seats, quantity=booking.quantity, paid=booking.status == "confirmed",
    )


@public.post("/tickets/find", response_model=BookingOut)
def find(body: FindIn, session: Session = Depends(get_session)):
    """The whole ticket, for the right reference AND the guest's name together. A wrong
    reference and a wrong name get exactly the same reply."""
    booking = by_reference(session, body.reference)
    # compare the name even when there is no booking, so both misses take about as long
    real_name = session.get(User, booking.user_id).name if booking else ""
    if not same_name(body.name, real_name) or booking is None:
        raise HTTPException(404, NOT_FOUND)
    return booking_out(session, booking)


@mine.get("/tickets/me", response_model=list[TicketRow])
def my_tickets(user: User = Depends(current_user), session: Session = Depends(get_session)):
    """Your paid bookings, held places and expired holds, newest first. Cancelled holds are left out."""
    now = session.scalar(select(func.now()))  # the database's clock, the one holds expire by
    rows = []
    holds = session.scalars(select(Hold).where(Hold.user_id == user.id, Hold.status != "cancelled")).all()
    for hold in holds:
        tier = session.get(Tier, hold.tier_id)
        event = session.get(Event, tier.event_id)
        ticket = None
        if hold.status == "paid":
            status = "paid"
            ticket = booking_out(session, session.scalar(select(Booking).where(Booking.hold_id == hold.id)))
        elif hold.status == "active" and hold.expires_at > now:
            status = "held"
        else:
            # an active hold past its time is expired, even if the sweep has not marked it yet
            status = "expired"
        rows.append(TicketRow(
            status=status, created_at=hold.created_at, event_name=event.name, venue=event.venue,
            starts_at=event.starts_at, tier_name=tier.name, quantity=hold.quantity, hold_id=hold.id,
            expires_at=hold.expires_at, ticket=ticket,
        ))
    rows.sort(key=lambda row: row.created_at, reverse=True)
    return rows
