"""Match experience booking: places are sold by count, not picked on a seat map."""
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import current_user
from app.config import hold_seconds
from app.db import get_session
from app.inventory import lock_tier, release_expired, sweep
from app.models import Booking, BookingSeat, Event, Hold, Tier, User
from app.schemas import BookingOut, EventOut, HoldIn, HoldOut, TierOut

# every route here needs a logged-in guest
router = APIRouter(dependencies=[Depends(current_user)])


def fee_for(base_paise: int) -> int:
    """10 percent, in whole paise. A fraction of a paisa is dropped, never charged."""
    return base_paise // 10


def lock_hold(session: Session, hold_id: uuid.UUID, user: User) -> tuple[Tier, Hold]:
    """Find your hold, then lock its tier first and the hold second."""
    hold = session.get(Hold, hold_id)
    if hold is None:
        raise HTTPException(404, "Hold not found")
    if hold.user_id != user.id:
        raise HTTPException(403, "This is not your hold")
    tier = lock_tier(session, hold.tier_id)
    session.refresh(hold, with_for_update=True)  # read it again: it may have changed while we waited
    return tier, hold


def booking_out(session: Session, booking: Booking) -> BookingOut:
    seats = session.scalars(
        select(BookingSeat.seat_no).where(BookingSeat.booking_id == booking.id).order_by(BookingSeat.seat_no)
    ).all()
    tier = session.get(Tier, booking.tier_id)
    event = session.get(Event, tier.event_id)
    return BookingOut(
        tier_name=tier.name, event_name=event.name, venue=event.venue, starts_at=event.starts_at,
        id=booking.id, tier_id=booking.tier_id, quantity=booking.quantity, base_paise=booking.base_paise,
        fee_paise=booking.fee_paise, total_paise=booking.total_paise, status=booking.status, seats=seats,
    )


@router.get("/events", response_model=list[EventOut])
def list_events(session: Session = Depends(get_session)):
    return session.scalars(select(Event).order_by(Event.starts_at)).all()


@router.get("/events/{event_id}/tiers", response_model=list[TierOut])
def list_tiers(event_id: uuid.UUID, session: Session = Depends(get_session)):
    if session.get(Event, event_id) is None:
        raise HTTPException(404, "Event not found")
    sweep(session, event_id)  # give back expired places before showing the counts
    return session.scalars(
        select(Tier).where(Tier.event_id == event_id).order_by(Tier.price_per_person.desc())
        .execution_options(populate_existing=True)
    ).all()


@router.post("/tiers/{tier_id}/holds", response_model=HoldOut, status_code=201)
def create_hold(
    tier_id: uuid.UUID,
    body: HoldIn,
    idempotency_key: str = Header(min_length=1, max_length=100),  # the "Idempotency-Key" header
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    """Set places aside for a few minutes while the buyer pays."""
    tier = lock_tier(session, tier_id)  # requests for this tier now queue here, one at a time
    release_expired(session, tier)

    # a retry of a request we already handled gets the same hold, and takes nothing more
    existing = session.scalar(select(Hold).where(Hold.user_id == user.id, Hold.idempotency_key == idempotency_key))
    if existing:
        if (existing.tier_id, existing.quantity) != (tier_id, body.quantity):
            raise HTTPException(409, "This Idempotency-Key was already used for a different request")
        session.commit()  # keeps any places released above
        return existing

    if body.quantity > tier.max_per_booking:
        raise HTTPException(422, f"At most {tier.max_per_booking} places per booking")

    # take the places only if enough are left: the check and the change are ONE statement
    taken = session.execute(
        update(Tier).where(Tier.id == tier_id, Tier.available >= body.quantity)
        .values(available=Tier.available - body.quantity)
        .execution_options(synchronize_session=False)
    ).rowcount
    if not taken:
        session.commit()
        raise HTTPException(409, "Not enough places left")

    hold = Hold(
        user_id=user.id, tier_id=tier_id, quantity=body.quantity, status="active",
        idempotency_key=idempotency_key,
        expires_at=func.clock_timestamp() + timedelta(seconds=hold_seconds()),  # the database's clock
    )
    session.add(hold)
    try:
        session.commit()  # the lower count and the hold are saved together, or not at all
    except IntegrityError:
        # the same key was just used on ANOTHER tier, which has its own lock. The database's
        # unique rule caught it, and the rollback puts our places back.
        session.rollback()
        raise HTTPException(409, "This Idempotency-Key was already used for a different request")
    session.refresh(hold)
    return hold


@router.delete("/holds/{hold_id}", response_model=HoldOut)
def cancel_hold(hold_id: uuid.UUID, user: User = Depends(current_user), session: Session = Depends(get_session)):
    """Give the places back. Cancelling again changes nothing."""
    tier, hold = lock_hold(session, hold_id, user)
    release_expired(session, tier)
    session.refresh(hold)
    if hold.status == "paid":
        raise HTTPException(409, "This hold is already paid and cannot be cancelled")
    if hold.status == "active":
        hold.status = "cancelled"
        tier.available += hold.quantity
    session.commit()
    return hold


@router.post("/holds/{hold_id}/pay", response_model=BookingOut)
def mock_pay(hold_id: uuid.UUID, user: User = Depends(current_user), session: Session = Depends(get_session)):
    """MOCK PAYMENT: no money moves and no card is asked for. It turns a hold into a booking."""
    tier, hold = lock_hold(session, hold_id, user)

    if hold.status == "paid":  # paying twice returns the booking made the first time
        return booking_out(session, session.scalar(select(Booking).where(Booking.hold_id == hold.id)))
    release_expired(session, tier)
    session.refresh(hold)
    if hold.status == "expired":
        session.commit()  # keep the places we just gave back
        raise HTTPException(410, "This hold has expired")
    if hold.status == "cancelled":
        raise HTTPException(409, "This hold was cancelled")

    base = tier.price_per_person * hold.quantity
    fee = fee_for(base)  # worked out here: the client never sends a price
    booking = Booking(
        user_id=user.id, tier_id=tier.id, hold_id=hold.id, quantity=hold.quantity, base_paise=base,
        fee_paise=fee, total_paise=base + fee, status="confirmed", idempotency_key=hold.idempotency_key,
    )
    session.add(booking)
    session.flush()  # to get the booking's id

    # the next numbers in order, so a group always sits together
    first = tier.next_seat
    session.add_all(
        BookingSeat(tier_id=tier.id, seat_no=number, booking_id=booking.id)
        for number in range(first, first + hold.quantity)
    )
    tier.next_seat = first + hold.quantity
    hold.status = "paid"  # these places are now "sold", so available does not change
    session.commit()  # booking, seats, counter and hold are saved together, or not at all
    return booking_out(session, booking)


@router.get("/bookings/me", response_model=list[BookingOut])
def my_bookings(user: User = Depends(current_user), session: Session = Depends(get_session)):
    bookings = session.scalars(select(Booking).where(Booking.user_id == user.id).order_by(Booking.created_at))
    return [booking_out(session, booking) for booking in bookings.all()]
