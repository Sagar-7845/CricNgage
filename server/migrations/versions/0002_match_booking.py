"""Match experience booking: events, tiers, holds, bookings and seats

Revision ID: 0002
Revises: 0001
"""
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def id_column():
    return sa.Column("id", sa.Uuid, primary_key=True)


def link(name, target):
    return sa.Column(name, sa.Uuid, sa.ForeignKey(target), nullable=False)


def created_at():
    return sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.create_table(
        "events",
        id_column(),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("venue", sa.String(100), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        created_at(),
        sa.UniqueConstraint("name", name="uq_events_name"),
    )
    op.create_table(
        "tiers",
        id_column(),
        link("event_id", "events.id"),
        sa.Column("name", sa.String(30), nullable=False),
        sa.Column("capacity", sa.Integer, nullable=False),
        sa.Column("available", sa.Integer, nullable=False),
        sa.Column("next_seat", sa.Integer, nullable=False),
        sa.Column("price_per_person", sa.BigInteger, nullable=False),
        sa.Column("max_per_booking", sa.Integer, nullable=False),
        created_at(),
        sa.UniqueConstraint("event_id", "name", name="uq_tiers_event_name"),
        sa.CheckConstraint("available >= 0 and available <= capacity", name="ck_tiers_available"),
        sa.CheckConstraint("next_seat >= 1 and next_seat <= capacity + 1", name="ck_tiers_next_seat"),
        sa.CheckConstraint("price_per_person > 0 and max_per_booking > 0", name="ck_tiers_positive"),
    )
    op.create_table(
        "holds",
        id_column(),
        link("user_id", "users.id"),
        link("tier_id", "tiers.id"),
        sa.Column("quantity", sa.Integer, nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(9), nullable=False),
        sa.Column("idempotency_key", sa.String(100), nullable=False),
        created_at(),
        sa.UniqueConstraint("user_id", "idempotency_key", name="uq_holds_user_key"),
        sa.CheckConstraint("status in ('active', 'expired', 'cancelled', 'paid')", name="ck_holds_status"),
        sa.CheckConstraint("quantity > 0", name="ck_holds_quantity"),
    )
    # only the holds the sweep looks for
    op.create_index("ix_holds_active_expiry", "holds", ["tier_id", "expires_at"],
                    postgresql_where=sa.text("status = 'active'"))
    op.create_table(
        "bookings",
        id_column(),
        link("user_id", "users.id"),
        link("tier_id", "tiers.id"),
        link("hold_id", "holds.id"),
        sa.Column("quantity", sa.Integer, nullable=False),
        sa.Column("base_paise", sa.BigInteger, nullable=False),
        sa.Column("fee_paise", sa.BigInteger, nullable=False),
        sa.Column("total_paise", sa.BigInteger, nullable=False),
        sa.Column("status", sa.String(9), nullable=False),
        sa.Column("idempotency_key", sa.String(100), nullable=False),
        created_at(),
        sa.UniqueConstraint("hold_id", name="uq_bookings_hold"),
        sa.UniqueConstraint("user_id", "idempotency_key", name="uq_bookings_user_key"),
        sa.CheckConstraint("status = 'confirmed'", name="ck_bookings_status"),
        # bigint division drops the fraction of a paisa
        sa.CheckConstraint("fee_paise = base_paise / 10", name="ck_bookings_fee"),
        sa.CheckConstraint("total_paise = base_paise + fee_paise", name="ck_bookings_total"),
    )
    op.create_index("ix_bookings_user_id", "bookings", ["user_id"])
    op.create_table(
        "booking_seats",
        sa.Column("id", sa.BigInteger, primary_key=True),
        link("tier_id", "tiers.id"),
        sa.Column("seat_no", sa.Integer, nullable=False),
        link("booking_id", "bookings.id"),
        sa.UniqueConstraint("tier_id", "seat_no", name="uq_booking_seats_tier_seat"),
    )
    op.create_index("ix_booking_seats_booking_id", "booking_seats", ["booking_id"])


def downgrade() -> None:
    for table in ("booking_seats", "bookings", "holds", "tiers", "events"):
        op.drop_table(table)
