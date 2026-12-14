"""The database tables. Rules that must never break are written as database constraints,
so they hold even if the code has a bug or two requests arrive at the same moment."""
import uuid
from datetime import datetime

from sqlalchemy import (BigInteger, CheckConstraint, DateTime, ForeignKey, Index, Integer, String,
                        UniqueConstraint, func, text)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.tickets import new_reference


class Base(DeclarativeBase):
    pass


def new_id():
    # random ids cannot be guessed, unlike 1, 2, 3
    return mapped_column(primary_key=True, default=uuid.uuid4)


def created_now():
    # the database fills in the time, using its own clock
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class User(Base):
    """Everyone starts as a guest. Saving an account adds a username and a password hash to the
    same row, so the id, and with it every ticket, point and room, stays the same."""
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = new_id()
    name: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = created_now()
    username: Mapped[str | None] = mapped_column(String(20))  # None for a guest
    password_hash: Mapped[str | None] = mapped_column(String(255))  # argon2id; never sent anywhere
    __table_args__ = (
        # unique ignoring case: "Sagar" and "sagar" cannot both exist
        Index("uq_users_username_lower", text("lower(username)"), unique=True),
    )


class LoginFailure(Base):
    """Failed sign-ins, counted per username ("user:sagar") and per address ("ip:1.2.3.4"),
    kept in the database so a server restart does not reset them."""
    __tablename__ = "login_failures"
    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    failures: Mapped[int] = mapped_column(Integer)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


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
    # the web app's own id for this player, so its leaderboard can match the two
    player_ref: Mapped[str | None] = mapped_column(String(64))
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
    # when different answers pay differently: {"yes": 33, "no": 14}
    choice_points: Mapped[dict | None] = mapped_column(JSONB)
    # the web app's name for this question, so asking to open it twice opens it once
    ref: Mapped[str | None] = mapped_column(String(80))
    locks_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    correct_choice: Mapped[str | None] = mapped_column(String(50))
    status: Mapped[str] = mapped_column(String(7), default="open")
    created_at: Mapped[datetime] = created_now()
    __table_args__ = (
        CheckConstraint("status in ('open', 'closed', 'settled')", name="ck_call_windows_status"),
        CheckConstraint("points > 0", name="ck_call_windows_points"),
        UniqueConstraint("room_id", "ref", name="uq_call_windows_room_ref"),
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


class Counter(Base):
    """A running count for the "Under the hood" page, for example how often a retry was answered."""
    __tablename__ = "counters"
    name: Mapped[str] = mapped_column(String(40), primary_key=True)
    value: Mapped[int] = mapped_column(BigInteger)


# ---- match experience booking. Money is always a whole number of paise, never a decimal. ----

class Event(Base):
    __tablename__ = "events"
    id: Mapped[uuid.UUID] = new_id()
    name: Mapped[str] = mapped_column(String(100))
    venue: Mapped[str] = mapped_column(String(100))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_now()
    __table_args__ = (UniqueConstraint("name", name="uq_events_name"),)


class Tier(Base):
    """A kind of package, sold by count: capacity = available + active holds + sold."""
    __tablename__ = "tiers"
    id: Mapped[uuid.UUID] = new_id()
    event_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("events.id"))
    name: Mapped[str] = mapped_column(String(30))
    capacity: Mapped[int] = mapped_column(Integer)
    available: Mapped[int] = mapped_column(Integer)
    next_seat: Mapped[int] = mapped_column(Integer)  # the next seat number to hand out
    price_per_person: Mapped[int] = mapped_column(BigInteger)  # paise
    max_per_booking: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = created_now()
    __table_args__ = (
        UniqueConstraint("event_id", "name", name="uq_tiers_event_name"),
        CheckConstraint("available >= 0 and available <= capacity", name="ck_tiers_available"),
        CheckConstraint("next_seat >= 1 and next_seat <= capacity + 1", name="ck_tiers_next_seat"),
        CheckConstraint("price_per_person > 0 and max_per_booking > 0", name="ck_tiers_positive"),
    )


class Hold(Base):
    """Places set aside for a short time while the buyer pays."""
    __tablename__ = "holds"
    id: Mapped[uuid.UUID] = new_id()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    tier_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tiers.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(9))
    idempotency_key: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = created_now()
    __table_args__ = (
        UniqueConstraint("user_id", "idempotency_key", name="uq_holds_user_key"),
        CheckConstraint("status in ('active', 'expired', 'cancelled', 'paid')", name="ck_holds_status"),
        CheckConstraint("quantity > 0", name="ck_holds_quantity"),
        Index("ix_holds_active_expiry", "tier_id", "expires_at", postgresql_where=text("status = 'active'")),
    )


class Booking(Base):
    __tablename__ = "bookings"
    id: Mapped[uuid.UUID] = new_id()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    tier_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tiers.id"))
    hold_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("holds.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    base_paise: Mapped[int] = mapped_column(BigInteger)
    fee_paise: Mapped[int] = mapped_column(BigInteger)
    total_paise: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(9))
    idempotency_key: Mapped[str] = mapped_column(String(100))  # the key of the hold it came from
    # the short code on the ticket and in its QR code, made when the row is added (app/tickets.py)
    reference: Mapped[str] = mapped_column(String(10), default=new_reference)
    created_at: Mapped[datetime] = created_now()
    __table_args__ = (
        UniqueConstraint("reference", name="uq_bookings_reference"),
        UniqueConstraint("hold_id", name="uq_bookings_hold"),  # one hold can be paid only once
        UniqueConstraint("user_id", "idempotency_key", name="uq_bookings_user_key"),
        CheckConstraint("status = 'confirmed'", name="ck_bookings_status"),
        CheckConstraint("fee_paise = base_paise / 10", name="ck_bookings_fee"),
        CheckConstraint("total_paise = base_paise + fee_paise", name="ck_bookings_total"),
    )


class BookingSeat(Base):
    __tablename__ = "booking_seats"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    tier_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tiers.id"))
    seat_no: Mapped[int] = mapped_column(Integer)
    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("bookings.id"), index=True)
    # the same seat in a tier can never be sold twice
    __table_args__ = (UniqueConstraint("tier_id", "seat_no", name="uq_booking_seats_tier_seat"),)
