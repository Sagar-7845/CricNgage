import uuid

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth import current_user
from app.counters import answered_again, refused
from app.db import get_session
from app.models import Call, CallWindow, LedgerEntry, User
from app.permissions import lock_window, require_host, require_member
from app.schemas import CallIn, CallOut, SettleIn, SettleOut, WindowOut

router = APIRouter(prefix="/windows")


def is_locked(session: Session, window: CallWindow) -> bool:
    """Closed, settled, or past its lock time by the database's clock (never the phone's)."""
    if window.status != "open":
        return True
    return session.scalar(select(func.clock_timestamp() >= window.locks_at))


def my_call(session: Session, window_id: uuid.UUID, user_id: uuid.UUID) -> Call | None:
    return session.scalar(select(Call).where(Call.window_id == window_id, Call.user_id == user_id))


def replay_or_conflict(session: Session, call: Call, key: str, choice: str) -> Call:
    """A call already exists. The exact same request again gets the same answer back;
    anything else is a conflict."""
    if call.idempotency_key == key and call.choice == choice:
        return call
    if call.idempotency_key == key:
        raise refused(session, 409, "This Idempotency-Key was already used with a different choice")
    raise refused(session, 409, "You have already made a call in this window")


@router.post("/{window_id}/calls", response_model=CallOut, status_code=201)
def make_call(
    window_id: uuid.UUID,
    body: CallIn,
    idempotency_key: str = Header(min_length=1, max_length=100),  # the "Idempotency-Key" header
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    # shared lock: the host cannot close or settle this window while we are in the middle
    window = lock_window(session, window_id, shared=True)
    require_member(session, window.room_id, user)

    # a retry of a call that was saved earlier gets the same result, even after the lock
    existing = my_call(session, window_id, user.id)
    if existing:
        saved = replay_or_conflict(session, existing, idempotency_key, body.choice)
        answered_again(session)
        return saved

    if is_locked(session, window):
        raise refused(session, 423, "This call window is locked")
    if window.choice_points and body.choice not in window.choice_points:
        raise HTTPException(422, "That is not one of the answers for this question")

    # "insert, unless this user already has a call here". When many identical requests
    # arrive together, the database lets exactly one of them insert.
    added = session.execute(
        insert(Call)
        .values(window_id=window_id, user_id=user.id, choice=body.choice, idempotency_key=idempotency_key)
        .on_conflict_do_nothing(constraint="uq_calls_window_user")
    ).rowcount
    session.commit()
    # read what is really stored: ours, or the one that got there first
    saved = replay_or_conflict(session, my_call(session, window_id, user.id), idempotency_key, body.choice)
    if not added:
        answered_again(session)
    return saved


@router.post("/{window_id}/close", response_model=WindowOut)
def close_window(window_id: uuid.UUID, user: User = Depends(current_user), session: Session = Depends(get_session)):
    """The host locks the window early. Closing again changes nothing."""
    window = lock_window(session, window_id, shared=False)
    require_host(session, window.room_id, user)
    if window.status == "open":
        window.status = "closed"
        # keep the earlier time if it had already locked by itself
        window.locks_at = func.least(window.locks_at, func.clock_timestamp())
        session.commit()
        session.refresh(window)
    return window


@router.post("/{window_id}/settle", response_model=SettleOut)
def settle_window(window_id: uuid.UUID, body: SettleIn, user: User = Depends(current_user),
                  session: Session = Depends(get_session)):
    """Set the correct answer and pay the right calls. Only the first settle does anything."""
    # exclusive lock: two settles at once happen one after the other
    window = lock_window(session, window_id, shared=False)
    require_host(session, window.room_id, user)

    if window.status == "settled":
        answered_again(session)
    else:
        if not is_locked(session, window):
            raise refused(session, 409, "The window is still open: close it or wait for the lock time")
        if window.choice_points and body.correct_choice not in window.choice_points:
            raise HTTPException(422, "That is not one of the answers for this question")
        window.status = "settled"
        window.correct_choice = body.correct_choice
        winners = session.scalars(
            select(Call.user_id).where(Call.window_id == window_id, Call.choice == body.correct_choice)
        ).all()
        points = window.choice_points[body.correct_choice] if window.choice_points else window.points
        if winners:
            rows = [
                {"user_id": winner, "room_id": window.room_id, "source_type": "call_window",
                 "source_id": window_id, "points": points}
                for winner in winners
            ]
            # the unique constraint is a second safety net against paying twice
            session.execute(insert(LedgerEntry).values(rows).on_conflict_do_nothing(constraint="uq_ledger_user_source"))
        session.commit()  # status, answer and points are saved together, or not at all

    paid = session.scalar(
        select(func.count()).select_from(LedgerEntry)
        .where(LedgerEntry.source_type == "call_window", LedgerEntry.source_id == window_id)
    )
    return SettleOut(window_id=window_id, status=window.status, correct_choice=window.correct_choice, winners=paid)
