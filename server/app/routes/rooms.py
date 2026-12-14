import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth import current_user
from app.db import get_session
from app.models import Call, CallWindow, LedgerEntry, Room, RoomMember, User
from app.permissions import require_host, require_member, require_room
from app.schemas import JoinIn, LeaderRow, RoomIn, RoomOut, WindowIn, WindowOut, WindowState

router = APIRouter(prefix="/rooms")


@router.post("", response_model=RoomOut, status_code=201)
def create_room(body: RoomIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
    room = Room(name=body.name, match_id=body.match_id, created_by=user.id)
    session.add(room)
    session.flush()  # send the room to the database now, to get its id
    session.add(RoomMember(room_id=room.id, user_id=user.id, role="host", player_ref=body.player_ref))
    session.commit()  # the room and its host are saved together, or not at all
    return RoomOut(id=room.id, name=room.name, match_id=room.match_id, role="host")


@router.post("/{room_id}/join", response_model=RoomOut)
def join_room(room_id: uuid.UUID, body: JoinIn | None = None, user: User = Depends(current_user),
              session: Session = Depends(get_session)):
    room = require_room(session, room_id)
    player_ref = body.player_ref if body else None
    # joining twice changes nothing (and the host stays the host)
    session.execute(
        insert(RoomMember).values(room_id=room_id, user_id=user.id, role="fan", player_ref=player_ref)
        .on_conflict_do_nothing()
    )
    session.commit()
    member = require_member(session, room_id, user)
    if player_ref and member.player_ref != player_ref:
        member.player_ref = player_ref
        session.commit()
    return RoomOut(id=room.id, name=room.name, match_id=room.match_id, role=member.role)


@router.post("/{room_id}/windows", response_model=WindowOut, status_code=201)
def open_window(room_id: uuid.UUID, body: WindowIn, user: User = Depends(current_user),
                session: Session = Depends(get_session)):
    require_room(session, room_id)
    require_host(session, room_id, user)
    window_id = uuid.uuid4()
    # "insert, unless this room already has a question with this ref": opening twice opens once
    session.execute(
        insert(CallWindow).values(
            id=window_id,
            room_id=room_id,
            type=body.type,
            points=body.points or max(body.choice_points.values()),
            choice_points=body.choice_points,
            ref=body.ref,
            status="open",
            # worked out by the database, from the database's clock
            locks_at=func.clock_timestamp() + timedelta(seconds=body.lock_seconds),
        ).on_conflict_do_nothing(constraint="uq_call_windows_room_ref")
    )
    session.commit()
    if body.ref is None:
        return session.get(CallWindow, window_id)
    return session.scalar(select(CallWindow).where(CallWindow.room_id == room_id, CallWindow.ref == body.ref))


@router.get("/{room_id}/windows", response_model=list[WindowState])
def list_windows(room_id: uuid.UUID, user: User = Depends(current_user), session: Session = Depends(get_session)):
    """The room's questions, newest first, with your own answer."""
    require_room(session, room_id)
    require_member(session, room_id, user)
    locked = (CallWindow.status != "open") | (func.clock_timestamp() >= CallWindow.locks_at)
    windows = session.execute(
        select(CallWindow, locked.label("locked")).where(CallWindow.room_id == room_id)
        .order_by(CallWindow.created_at.desc()).limit(60)
    ).all()
    ids = [window.id for window, _ in windows]
    mine = dict(session.execute(
        select(Call.window_id, Call.choice).where(Call.window_id.in_(ids), Call.user_id == user.id)
    ).all())
    counts: dict[uuid.UUID, dict[str, int]] = {}
    for window_id, choice, count in session.execute(
        select(Call.window_id, Call.choice, func.count()).where(Call.window_id.in_(ids))
        .group_by(Call.window_id, Call.choice)
    ):
        counts.setdefault(window_id, {})[choice] = count
    return [
        WindowState(
            id=window.id, ref=window.ref, type=window.type, status=window.status, locked=is_over,
            correct_choice=window.correct_choice, my_choice=mine.get(window.id),
            choice_counts=counts.get(window.id, {}) if is_over else None,
        )
        for window, is_over in windows
    ]


@router.get("/{room_id}/leaderboard", response_model=list[LeaderRow])
def leaderboard(room_id: uuid.UUID, user: User = Depends(current_user), session: Session = Depends(get_session)):
    require_room(session, room_id)
    require_member(session, room_id, user)
    # no "total" is stored anywhere: it is added up from the ledger every time
    total = func.coalesce(func.sum(LedgerEntry.points), 0)
    query = (
        select(func.rank().over(order_by=total.desc()).label("rank"), User.id, User.name,
               RoomMember.player_ref, total.label("points"))
        .select_from(RoomMember)
        .join(User, User.id == RoomMember.user_id)
        # outer join: members with no points yet still appear, with 0
        .outerjoin(LedgerEntry, (LedgerEntry.user_id == RoomMember.user_id) & (LedgerEntry.room_id == room_id))
        .where(RoomMember.room_id == room_id)
        .group_by(User.id, User.name, RoomMember.player_ref)
        .order_by(total.desc(), User.name)
    )
    # the same points again, split by the kind of question
    by_type: dict[uuid.UUID, dict[str, int]] = {}
    for user_id, kind, points in session.execute(
        select(LedgerEntry.user_id, CallWindow.type, func.sum(LedgerEntry.points))
        .join(CallWindow, CallWindow.id == LedgerEntry.source_id)
        .where(LedgerEntry.room_id == room_id, LedgerEntry.source_type == "call_window")
        .group_by(LedgerEntry.user_id, CallWindow.type)
    ):
        by_type.setdefault(user_id, {})[kind] = points
    return [
        LeaderRow(rank=r.rank, user_id=r.id, name=r.name, points=r.points, player_ref=r.player_ref,
                  by_type=by_type.get(r.id, {}))
        for r in session.execute(query)
    ]
