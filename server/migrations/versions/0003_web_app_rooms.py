"""Rooms used by the web app: per-answer points, a name for each question, and the player's id

Revision ID: 0003
Revises: 0002
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("room_members", sa.Column("player_ref", sa.String(64)))
    op.add_column("call_windows", sa.Column("choice_points", JSONB))
    op.add_column("call_windows", sa.Column("ref", sa.String(80)))
    op.create_unique_constraint("uq_call_windows_room_ref", "call_windows", ["room_id", "ref"])


def downgrade() -> None:
    op.drop_constraint("uq_call_windows_room_ref", "call_windows", type_="unique")
    op.drop_column("call_windows", "ref")
    op.drop_column("call_windows", "choice_points")
    op.drop_column("room_members", "player_ref")
