from fastapi import APIRouter, Depends
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.auth import bearer, current_user, make_token, renew_token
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


@router.post("/auth/refresh", response_model=GuestOut)
def refresh(user: User = Depends(current_user), header: HTTPAuthorizationCredentials = Depends(bearer)):
    """Swap a token that still works for a fresh one. An expired token cannot be renewed."""
    token, expires_at = renew_token(header.credentials, user.id)
    return GuestOut(user_id=user.id, token=token, expires_at=expires_at)
