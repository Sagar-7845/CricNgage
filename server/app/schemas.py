"""The shapes of request and response bodies. FastAPI checks every request against these."""
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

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


class RoomOut(BaseModel):
    id: uuid.UUID
    name: str
    match_id: str
    role: str  # your role in this room


class WindowIn(BaseModel):
    model_config = TRIM
    type: str = Field(min_length=1, max_length=40)
    points: int = Field(ge=1, le=1000)
    # the client says how long; the server's clock decides the actual lock time
    lock_seconds: int = Field(ge=1, le=3600)


class WindowOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    room_id: uuid.UUID
    type: str
    points: int
    locks_at: datetime
    status: str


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
    payment: str = "MOCK payment: no money was taken"
