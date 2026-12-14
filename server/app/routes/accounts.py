"""Saving a guest as an account, and signing in to it again later.

There is no email address, so there is no email check, no password reset and no Google sign-in.
"""
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.accounts import (WRONG, clear_failures, hash_password, limit_keys, locked_minutes, password_matches,
                          password_problem, record_failure, username_problem)
from app.auth import current_user, make_token
from app.db import get_session
from app.models import User
from app.routes.profile import profile_of
from app.schemas import AccountIn, ProfileOut, SignInOut

router = APIRouter()


@router.post("/auth/account", response_model=ProfileOut)
def save_account(body: AccountIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
    """Add a username and password to the guest you are now. Your id does not change, so your
    tickets, points and rooms stay exactly as they are."""
    if user.username is not None:
        raise HTTPException(409, "This is already a saved account.")
    username = body.username.strip()
    problem = username_problem(username) or password_problem(body.password)
    if problem:
        raise HTTPException(422, problem)
    user.username = username
    user.password_hash = hash_password(body.password)
    try:
        session.commit()
    except IntegrityError:  # the unique index on lower(username), even for two requests at once
        session.rollback()
        raise HTTPException(409, "That username is taken. Try another.")
    return profile_of(session, user)


@router.post("/auth/login", response_model=SignInOut)
def sign_in(body: AccountIn, request: Request, session: Session = Depends(get_session)):
    """Sign in to a saved account. Every failure, whatever the reason, gives the same answer."""
    # the address as uvicorn reports it; see DEPLOY.md for what this means behind Render's proxy
    keys = limit_keys(body.username, request.client.host if request.client else "unknown")
    minutes = locked_minutes(session, keys)
    if minutes:
        raise HTTPException(429, f"Too many failed sign-ins. Try again in {minutes} minute{'s' if minutes > 1 else ''}.")
    user = session.scalar(select(User).where(func.lower(User.username) == body.username.strip().lower()))
    if not password_matches(user.password_hash if user else None, body.password):
        record_failure(session, keys)
        session.commit()
        raise HTTPException(401, WRONG)
    clear_failures(session, body.username)
    session.commit()
    token, expires_at = make_token(user.id)
    return SignInOut(user_id=user.id, token=token, expires_at=expires_at, name=user.name, username=user.username)
