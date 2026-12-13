"""Who may do what. Every route asks here, so the rules live in one place."""
import uuid

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import CallWindow, Room, RoomMember, User


def require_room(session: Session, room_id: uuid.UUID) -> Room:
    room = session.get(Room, room_id)
    if room is None:
        raise HTTPException(404, "Room not found")
    return room


def require_member(session: Session, room_id: uuid.UUID, user: User) -> RoomMember:
    member = session.get(RoomMember, (room_id, user.id))
    if member is None:
        raise HTTPException(403, "You are not in this room")
    return member


def require_host(session: Session, room_id: uuid.UUID, user: User) -> None:
    if require_member(session, room_id, user).role != "host":
        raise HTTPException(403, "Only the host can do this")


def lock_window(session: Session, window_id: uuid.UUID, *, shared: bool) -> CallWindow:
    """Read a window and lock its row until this request's transaction ends.
    shared=True  (making a call): many calls can hold the lock together.
    shared=False (close, settle): waits for calls in progress and holds back new ones."""
    query = select(CallWindow).where(CallWindow.id == window_id).with_for_update(read=shared)
    window = session.scalar(query)
    if window is None:
        raise HTTPException(404, "Call window not found")
    return window
