"""The shapes of request and response bodies. FastAPI checks every request against these."""
import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, model_validator

# trims spaces, so "   " counts as empty
TRIM = ConfigDict(str_strip_whitespace=True)


class GuestIn(BaseModel):
    model_config = TRIM
    name: str = Field(default="Guest", min_length=1, max_length=20)


class GuestOut(BaseModel):
    user_id: uuid.UUID
    token: str
    expires_at: datetime


class RoomIn(BaseModel):
    model_config = TRIM
    name: str = Field(min_length=1, max_length=50)
    match_id: str = Field(min_length=1, max_length=50)
    player_ref: str | None = Field(default=None, min_length=1, max_length=64)


class JoinIn(BaseModel):
    model_config = TRIM
    player_ref: str | None = Field(default=None, min_length=1, max_length=64)


class HandOverIn(BaseModel):
    model_config = TRIM
    player_ref: str = Field(min_length=1, max_length=64)  # who becomes host


class RoomOut(BaseModel):
    id: uuid.UUID
    name: str
    match_id: str
    role: str  # your role in this room


class WindowIn(BaseModel):
    model_config = TRIM
    type: str = Field(min_length=1, max_length=40)
    # either one `points` for the right answer, or `choice_points` naming every answer allowed
    points: int | None = Field(default=None, ge=1, le=1000)
    choice_points: dict[str, Annotated[int, Field(ge=1, le=1000)]] | None = Field(default=None, min_length=2, max_length=10)
    ref: str | None = Field(default=None, min_length=1, max_length=80)
    # the client says how long; the server's clock decides the actual lock time
    lock_seconds: int = Field(ge=1, le=3600)

    @model_validator(mode="after")
    def has_points(self):
        if self.points is None and self.choice_points is None:
            raise ValueError("Give points or choice_points")
        return self


class WindowOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    room_id: uuid.UUID
    type: str
    points: int
    locks_at: datetime
    status: str


class WindowState(BaseModel):
    """One question as a room member sees it."""
    id: uuid.UUID
    ref: str | None
    type: str
    status: str
    locked: bool
    correct_choice: str | None
    my_choice: str | None
    # how many picked each answer. None until the window locks, so nobody can copy.
    choice_counts: dict[str, int] | None


class CallIn(BaseModel):
    model_config = TRIM
    choice: str = Field(min_length=1, max_length=50)


class CallOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    window_id: uuid.UUID
    user_id: uuid.UUID
    choice: str
    created_at: datetime


class SettleIn(BaseModel):
    model_config = TRIM
    correct_choice: str = Field(min_length=1, max_length=50)


class SettleOut(BaseModel):
    window_id: uuid.UUID
    status: str
    correct_choice: str
    winners: int


class LeaderRow(BaseModel):
    rank: int
    user_id: uuid.UUID
    name: str
    points: int
    player_ref: str | None
    role: str  # "host" or "fan"
    by_type: dict[str, int]  # the same points, split by the kind of question


class LabIn(BaseModel):
    attempts: int = Field(default=200, ge=1, le=500)


# ---- match experience booking. Money fields are whole paise. ----

class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    venue: str
    starts_at: datetime


class TierOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    capacity: int
    available: int
    price_per_person: int
    max_per_booking: int


class HoldIn(BaseModel):
    quantity: int = Field(ge=1, le=1000)


class HoldOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    tier_id: uuid.UUID
    quantity: int
    status: str
    expires_at: datetime


class BookingOut(BaseModel):
    id: uuid.UUID
    tier_id: uuid.UUID
    quantity: int
    base_paise: int
    fee_paise: int
    total_paise: int
    status: str
    seats: list[int]
    # what was booked, so a ticket can be shown without more requests
    tier_name: str
    event_name: str
    venue: str
    starts_at: datetime
    payment: str = "MOCK payment: no money was taken"
    reference: str  # the code on the ticket and in its QR code
    guest_name: str  # the name of the guest who booked, shown on their own ticket


class TicketCheck(BaseModel):
    """What the QR code's page may show to anyone holding the reference: no name, no price."""
    reference: str
    event_name: str
    venue: str
    starts_at: datetime
    tier_name: str
    seats: list[int]
    quantity: int
    paid: bool


class FindIn(BaseModel):
    model_config = TRIM
    reference: str = Field(min_length=1, max_length=20)
    name: str = Field(min_length=1, max_length=20)


class TicketRow(BaseModel):
    """One line of "My tickets": a paid booking, a hold waiting for payment, or an expired hold."""
    status: str  # "paid" | "held" | "expired"
    created_at: datetime
    event_name: str
    venue: str
    starts_at: datetime
    tier_name: str
    quantity: int
    hold_id: uuid.UUID
    expires_at: datetime
    ticket: BookingOut | None  # only for a paid booking


class ProfileOut(BaseModel):
    user_id: uuid.UUID
    name: str
    # every point this guest has won on the server: the sum of their ledger rows, in all rooms
    points: int
    username: str | None = None  # None while this is a guest without a saved account
    tickets: int = 0  # paid bookings, so the app can warn before they would be left behind


class AccountIn(BaseModel):
    """A username and password. The rules are checked in app/accounts.py, so that a refusal
    explains itself in plain words and never repeats what was typed."""
    username: str = Field(max_length=200)
    password: str = Field(max_length=1000)  # not trimmed: spaces are part of a password


class SignInOut(BaseModel):
    user_id: uuid.UUID
    token: str
    expires_at: datetime
    name: str
    username: str


class RenameIn(BaseModel):
    model_config = TRIM
    name: str = Field(min_length=1, max_length=20)
