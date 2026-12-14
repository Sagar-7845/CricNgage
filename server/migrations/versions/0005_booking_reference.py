"""A short random reference on every booking, for the ticket and its QR code

Revision ID: 0005
Revises: 0004

Existing bookings are given a reference too, then the column becomes required and unique.
"""
import secrets

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

# the same alphabet and length as app/tickets.py (copied, so this file never changes with the app)
ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def upgrade() -> None:
    op.add_column("bookings", sa.Column("reference", sa.String(10), nullable=True))
    connection = op.get_bind()
    used = set()
    for (booking_id,) in connection.execute(sa.text("select id from bookings")).all():
        reference = None
        while reference is None or reference in used:
            reference = "".join(secrets.choice(ALPHABET) for _ in range(10))
        used.add(reference)
        connection.execute(sa.text("update bookings set reference = :r where id = :id"), {"r": reference, "id": booking_id})
    op.alter_column("bookings", "reference", nullable=False)
    op.create_unique_constraint("uq_bookings_reference", "bookings", ["reference"])


def downgrade() -> None:
    op.drop_constraint("uq_bookings_reference", "bookings", type_="unique")
    op.drop_column("bookings", "reference")
