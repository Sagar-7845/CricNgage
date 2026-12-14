"""Accounts: an optional username and password on a user, and counts of failed sign-ins

Revision ID: 0006
Revises: 0005

Backward compatible, so the old server code keeps working while it is still deployed:
it only adds two nullable columns (the old code never reads or writes them), a unique index on
lower(username) (every existing row has no username, and NULLs never clash), and a new table.
"""
import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("username", sa.String(20), nullable=True))
    op.add_column("users", sa.Column("password_hash", sa.String(255), nullable=True))
    op.create_index("uq_users_username_lower", "users", [sa.text("lower(username)")], unique=True)
    op.create_table(
        "login_failures",
        sa.Column("key", sa.String(80), primary_key=True),
        sa.Column("failures", sa.Integer(), nullable=False),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_table("login_failures")
    op.drop_index("uq_users_username_lower", table_name="users")
    op.drop_column("users", "password_hash")
    op.drop_column("users", "username")
