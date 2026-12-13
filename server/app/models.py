"""The database tables. Rules that must never break are written as database constraints,
so they hold even if the code has a bug or two requests arrive at the same moment."""
import uuid
from datetime import datetime

from sqlalchemy import (BigInteger, CheckConstraint, DateTime, ForeignKey, Index, Integer, String,
                        UniqueConstraint, func, text)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


def new_id():
    # random ids cannot be guessed, unlike 1, 2, 3
    return mapped_column(primary_key=True, default=uuid.uuid4)


def created_now():
    # the database fills in the time, using its own clock
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = new_id()
    name: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = created_now()


class Room(Base):
    __tablename__ = "rooms"
    id: Mapped[uuid.UUID] = new_id()
    name: Mapped[str] = mapped_column(String(50))
    match_id: Mapped[str] = mapped_column(String(50))
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = created_now()


class RoomMember(Base):
    __tablename__ = "room_members"
    # the pair is the key, so a user can be in a room only once
    room_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("rooms.id"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    role: Mapped[str] = mapped_column(String(4))
    joined_at: Mapped[datetime] = created_now()
    __table_args__ = (
        CheckConstraint("role in ('fan', 'host')", name="ck_room_members_role"),
        # at most one host in each room
        Index("uq_room_members_one_host", "room_id", unique=True, postgresql_where=text("role = 'host'")),
    )


class BallEvent(Base):
    """What happened in the match, ball by ball. Rows are only ever added
    (a trigger created by the migration refuses updates and deletes)."""
    __tablename__ = "ball_events"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    match_id: Mapped[str] = mapped_column(String(50))
    seq: Mapped[int] = mapped_column(Integer)  # position in the match: 1, 2, 3 ...
    payload: Mapped[dict] = mapped_column(JSONB)
    created_at: Mapped[datetime] = created_now()
    __table_args__ = (UniqueConstraint("match_id", "seq", name="uq_ball_events_match_seq"),)


class CallWindow(Base):
    """A question that is open for a short time, for example "a wicket next over?"."""
    __tablename__ = "call_windows"
    id: Mapped[uuid.UUID] = new_id()
    room_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("rooms.id"), index=True)
    type: Mapped[str] = mapped_column(String(40))
    points: Mapped[int] = mapped_column(Integer)
    locks_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    correct_choice: Mapped[str | None] = mapped_column(String(50))
    status: Mapped[str] = mapped_column(String(7), default="open")
    created_at: Mapped[datetime] = created_now()
    __table_args__ = (
        CheckConstraint("status in ('open', 'closed', 'settled')", name="ck_call_windows_status"),
        CheckConstraint("points > 0", name="ck_call_windows_points"),
    )


class Call(Base):
    __tablename__ = "calls"
    id: Mapped[uuid.UUID] = new_id()
    window_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("call_windows.id"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    choice: Mapped[str] = mapped_column(String(50))
    idempotency_key: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = created_now()
    # one call per user per window, however many requests arrive
    __table_args__ = (UniqueConstraint("window_id", "user_id", name="uq_calls_window_user"),)


class LedgerEntry(Base):
    """The only record of points. A total is always the sum of these rows."""
    __tablename__ = "ledger_entries"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    room_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("rooms.id"), index=True)
    source_type: Mapped[str] = mapped_column(String(30))  # "call_window"
    source_id: Mapped[uuid.UUID] = mapped_column()  # the window's id
    points: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = created_now()
    # the same win can never be paid twice
    __table_args__ = (UniqueConstraint("user_id", "source_type", "source_id", name="uq_ledger_user_source"),)
