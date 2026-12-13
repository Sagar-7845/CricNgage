import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth import current_user
from app.db import get_session
from app.models import CallWindow, LedgerEntry, Room, RoomMember, User
from app.permissions import require_host, require_member, require_room
from app.schemas import LeaderRow, RoomIn, RoomOut, WindowIn, WindowOut

router = APIRouter(prefix="/rooms")


@router.post("", response_model=RoomOut, status_code=201)
def create_room(body: RoomIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
    room = Room(name=body.name, match_id=body.match_id, created_by=user.id)
    session.add(room)
    session.flush()  # send the room to the database now, to get its id
    session.add(RoomMember(room_id=room.id, user_id=user.id, role="host"))
    session.commit()  # the room and its host are saved together, or not at all
    return RoomOut(id=room.id, name=room.name, match_id=room.match_id, role="host")


@router.post("/{room_id}/join", response_model=RoomOut)
def join_room(room_id: uuid.UUID, user: User = Depends(current_user), session: Session = Depends(get_session)):
    room = require_room(session, room_id)
    # joining twice changes nothing (and the host stays the host)
    session.execute(insert(RoomMember).values(room_id=room_id, user_id=user.id, role="fan").on_conflict_do_nothing())
    session.commit()
    member = require_member(session, room_id, user)
    return RoomOut(id=room.id, name=room.name, match_id=room.match_id, role=member.role)


@router.post("/{room_id}/windows", response_model=WindowOut, status_code=201)
def open_window(room_id: uuid.UUID, body: WindowIn, user: User = Depends(current_user),
                session: Session = Depends(get_session)):
    require_room(session, room_id)
    require_host(session, room_id, user)
    window = CallWindow(
        room_id=room_id,
        type=body.type,
        points=body.points,
        # worked out by the database, from the database's clock
        locks_at=func.clock_timestamp() + timedelta(seconds=body.lock_seconds),
    )
    session.add(window)
    session.commit()
    session.refresh(window)  # read back the lock time the database chose
    return window


@router.get("/{room_id}/leaderboard", response_model=list[LeaderRow])
def leaderboard(room_id: uuid.UUID, user: User = Depends(current_user), session: Session = Depends(get_session)):
    require_room(session, room_id)
    require_member(session, room_id, user)
    # no "total" is stored anywhere: it is added up from the ledger every time
    total = func.coalesce(func.sum(LedgerEntry.points), 0)
    query = (
        select(func.rank().over(order_by=total.desc()).label("rank"), User.id, User.name, total.label("points"))
        .select_from(RoomMember)
        .join(User, User.id == RoomMember.user_id)
        # outer join: members with no points yet still appear, with 0
        .outerjoin(LedgerEntry, (LedgerEntry.user_id == RoomMember.user_id) & (LedgerEntry.room_id == room_id))
        .where(RoomMember.room_id == room_id)
        .group_by(User.id, User.name)
        .order_by(total.desc(), User.name)
    )
    return [LeaderRow(rank=r.rank, user_id=r.id, name=r.name, points=r.points) for r in session.execute(query)]
