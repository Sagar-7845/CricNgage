"""Guest login with a signed token (JWT). The server stores no sessions: it checks the
signature and the expiry time on every request."""
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import SESSION_HOURS, TOKEN_MINUTES, jwt_secret
from app.db import get_session
from app.models import User

bearer = HTTPBearer(auto_error=False)  # we raise the 401 ourselves


def make_token(user_id: uuid.UUID, born: int | None = None) -> tuple[str, datetime]:
    """`born` is when the user first logged in. It is carried over to every renewed token."""
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=TOKEN_MINUTES)
    claims = {"sub": str(user_id), "exp": expires_at, "born": born or int(now.timestamp())}
    return jwt.encode(claims, jwt_secret(), algorithm="HS256"), expires_at


def renew_token(token: str, user_id: uuid.UUID) -> tuple[str, datetime]:
    """A new token for the same user. `token` has already been checked by current_user."""
    born = jwt.decode(token, jwt_secret(), algorithms=["HS256"]).get("born")
    if born is None or datetime.now(timezone.utc).timestamp() - born > SESSION_HOURS * 3600:
        raise HTTPException(401, "Please log in again", headers={"WWW-Authenticate": "Bearer"})
    return make_token(user_id, born)


def current_user(
    header: HTTPAuthorizationCredentials | None = Depends(bearer),
    session: Session = Depends(get_session),
) -> User:
    not_logged_in = HTTPException(401, "Not logged in", headers={"WWW-Authenticate": "Bearer"})
    if header is None:
        raise not_logged_in
    try:
        # the algorithm is fixed here, so a token cannot choose a weaker one
        claims = jwt.decode(header.credentials, jwt_secret(), algorithms=["HS256"],
                            options={"require": ["exp", "sub"]})
        user = session.get(User, uuid.UUID(claims["sub"]))
    except (jwt.InvalidTokenError, ValueError):
        raise not_logged_in
    if user is None:
        raise not_logged_in
    return user
