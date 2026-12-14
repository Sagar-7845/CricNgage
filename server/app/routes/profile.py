"""Your profile: your guest name and the points you have won on the server."""
from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import current_user
from app.db import get_session
from app.models import Booking, LedgerEntry, User
from app.schemas import ProfileOut, RenameIn

router = APIRouter()


def profile_of(session: Session, user: User) -> ProfileOut:
    # a total is always the sum of ledger rows, never a number kept somewhere else
    points = session.scalar(select(func.coalesce(func.sum(LedgerEntry.points), 0)).where(LedgerEntry.user_id == user.id))
    tickets = session.scalar(select(func.count()).select_from(Booking).where(Booking.user_id == user.id))
    return ProfileOut(user_id=user.id, name=user.name, points=points, username=user.username, tickets=tickets)


@router.get("/me", response_model=ProfileOut)
def me(user: User = Depends(current_user), session: Session = Depends(get_session)):
    return profile_of(session, user)


@router.patch("/me", response_model=ProfileOut)
def rename(body: RenameIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
    """Change your guest name. It shows on your tickets and the room leaderboards."""
    user.name = body.name  # `user` was loaded by this same session, so this updates its row
    session.commit()
    return profile_of(session, user)
