"""Alembic runs this file to apply migrations. The address comes from DATABASE_URL."""
from alembic import context
from sqlalchemy import create_engine

from app.config import connect_args, database_url
from app.models import Base

engine = create_engine(database_url(), connect_args=connect_args())
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()
