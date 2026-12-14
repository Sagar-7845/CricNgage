"""Setting places aside. The booking endpoint and the concurrency lab both call place_hold,
so the lab tests the very code that real buyers use."""
import uuid
from datetime import timedelta

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import hold_seconds, max_active_holds
from app.inventory import lock_tier, release_expired
from app.models import Hold, Tier, User

KEY_REUSED = "This Idempotency-Key was already used for a different request"


class Refused(Exception):
    """The hold cannot be made. `status` is the HTTP code the endpoint answers with."""

    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status, self.detail = status, detail


def holds_in_progress(session: Session, user_id: uuid.UUID) -> int:
    """This person's holds that are still running, by the database's clock."""
    return session.scalar(
        select(func.count()).select_from(Hold)
        .where(Hold.user_id == user_id, Hold.status == "active", Hold.expires_at > func.clock_timestamp())
    )


def place_hold(session: Session, tier_id: uuid.UUID, user_id: uuid.UUID, quantity: int, key: str) -> tuple[Hold, bool]:
    """Returns (the hold, True if it is an earlier one handed back for a repeated request).
    Commits on success. Raises Refused otherwise.

    Locks are always taken in the same order, person then tier, so requests cannot deadlock."""
    # One person's holds are counted one request at a time, or two requests for two different
    # tiers could both see "one hold so far" and end up with three. key_share=True asks for the
    # lighter lock, which still lets other rows (a payment, a call) point at this user.
    session.execute(select(User.id).where(User.id == user_id).with_for_update(key_share=True))
    tier = lock_tier(session, tier_id)  # requests for this tier now queue here, one at a time
    release_expired(session, tier)

    # a retry of a request we already handled gets the same hold, and takes nothing more
    existing = session.scalar(select(Hold).where(Hold.user_id == user_id, Hold.idempotency_key == key))
    if existing:
        same_request = (existing.tier_id, existing.quantity) == (tier_id, quantity)
        session.commit()  # keeps any places released above
        if not same_request:
            raise Refused(409, KEY_REUSED)
        return existing, True

    if quantity > tier.max_per_booking:
        session.commit()
        raise Refused(422, f"At most {tier.max_per_booking} places per booking")

    limit = max_active_holds()
    if holds_in_progress(session, user_id) >= limit:
        session.commit()
        raise Refused(409, f"You already have {limit} holds. Pay for one or cancel it first.")

    # take the places only if enough are left: the check and the change are ONE statement
    taken = session.execute(
        update(Tier).where(Tier.id == tier_id, Tier.available >= quantity)
        .values(available=Tier.available - quantity)
        .execution_options(synchronize_session=False)
    ).rowcount
    if not taken:
        session.commit()
        raise Refused(409, "Not enough places left")

    hold = Hold(
        user_id=user_id, tier_id=tier_id, quantity=quantity, status="active", idempotency_key=key,
        expires_at=func.clock_timestamp() + timedelta(seconds=hold_seconds()),  # the database's clock
    )
    session.add(hold)
    try:
        session.commit()  # the lower count and the hold are saved together, or not at all
    except IntegrityError:
        # the same key was just used on ANOTHER tier. The database's unique rule caught it,
        # and the rollback puts our places back.
        session.rollback()
        raise Refused(409, KEY_REUSED)
    session.refresh(hold)
    return hold, False
