"""First tables

Revision ID: 0001
Revises:
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def now_column(name="created_at"):
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("name", sa.String(20), nullable=False),
        now_column(),
    )
    op.create_table(
        "rooms",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("name", sa.String(50), nullable=False),
        sa.Column("match_id", sa.String(50), nullable=False),
        sa.Column("created_by", sa.Uuid, sa.ForeignKey("users.id"), nullable=False),
        now_column(),
    )
    op.create_table(
        "room_members",
        sa.Column("room_id", sa.Uuid, sa.ForeignKey("rooms.id"), primary_key=True),
        sa.Column("user_id", sa.Uuid, sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("role", sa.String(4), nullable=False),
        now_column("joined_at"),
        sa.CheckConstraint("role in ('fan', 'host')", name="ck_room_members_role"),
    )
    op.create_index("uq_room_members_one_host", "room_members", ["room_id"], unique=True,
                    postgresql_where=sa.text("role = 'host'"))
    op.create_table(
        "ball_events",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("match_id", sa.String(50), nullable=False),
        sa.Column("seq", sa.Integer, nullable=False),
        sa.Column("payload", JSONB, nullable=False),
        now_column(),
        sa.UniqueConstraint("match_id", "seq", name="uq_ball_events_match_seq"),
    )
    # append-only: the database itself refuses to change or remove a ball
    op.execute("""
        create function refuse_ball_event_change() returns trigger language plpgsql as $$
        begin
            raise exception 'ball_events is append-only';
        end $$
    """)
    op.execute("""
        create trigger ball_events_append_only before update or delete on ball_events
        for each row execute function refuse_ball_event_change()
    """)
    op.create_table(
        "call_windows",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("room_id", sa.Uuid, sa.ForeignKey("rooms.id"), nullable=False),
        sa.Column("type", sa.String(40), nullable=False),
        sa.Column("points", sa.Integer, nullable=False),
        sa.Column("locks_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("correct_choice", sa.String(50)),
        sa.Column("status", sa.String(7), nullable=False),
        now_column(),
        sa.CheckConstraint("status in ('open', 'closed', 'settled')", name="ck_call_windows_status"),
        sa.CheckConstraint("points > 0", name="ck_call_windows_points"),
    )
    op.create_index("ix_call_windows_room_id", "call_windows", ["room_id"])
    op.create_table(
        "calls",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("window_id", sa.Uuid, sa.ForeignKey("call_windows.id"), nullable=False),
        sa.Column("user_id", sa.Uuid, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("choice", sa.String(50), nullable=False),
        sa.Column("idempotency_key", sa.String(100), nullable=False),
        now_column(),
        sa.UniqueConstraint("window_id", "user_id", name="uq_calls_window_user"),
    )
    op.create_table(
        "ledger_entries",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("user_id", sa.Uuid, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("room_id", sa.Uuid, sa.ForeignKey("rooms.id"), nullable=False),
        sa.Column("source_type", sa.String(30), nullable=False),
        sa.Column("source_id", sa.Uuid, nullable=False),
        sa.Column("points", sa.Integer, nullable=False),
        now_column(),
        sa.UniqueConstraint("user_id", "source_type", "source_id", name="uq_ledger_user_source"),
    )
    op.create_index("ix_ledger_entries_room_id", "ledger_entries", ["room_id"])


def downgrade() -> None:
    for table in ("ledger_entries", "calls", "call_windows", "ball_events", "room_members", "rooms", "users"):
        op.drop_table(table)
    op.execute("drop function refuse_ball_event_change()")
