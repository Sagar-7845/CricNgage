from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import make_token
from app.db import get_session
from app.models import User
from app.schemas import GuestIn, GuestOut

router = APIRouter()


@router.post("/auth/guest", response_model=GuestOut, status_code=201)
def guest_login(body: GuestIn | None = None, session: Session = Depends(get_session)):
    """Create a new guest user and hand back a token for them."""
    user = User(name=(body or GuestIn()).name)
    session.add(user)
    session.commit()
    token, expires_at = make_token(user.id)
    return GuestOut(user_id=user.id, token=token, expires_at=expires_at)
