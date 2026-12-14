"""Live counts of the protections at work, kept in the database so a restart does not lose them."""
from fastapi import HTTPException
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Counter

REPEATS = "repeats_answered"  # a repeated request answered from the saved result
CONFLICTS = "conflicts"  # 409: sold out, already called, key reused ...
LATE_CALLS = "late_calls"  # 423: a call refused because the window had locked
EXPIRED_HOLDS = "expired_holds"
NAMES = (REPEATS, CONFLICTS, LATE_CALLS, EXPIRED_HOLDS)


def bump(session: Session, name: str, by: int = 1) -> None:
    """Add to a counter in one statement, so two requests cannot lose each other's count.
    Saved when the caller's transaction is committed."""
    add = insert(Counter).values(name=name, value=by)
    session.execute(add.on_conflict_do_update(index_elements=[Counter.name], set_={"value": Counter.value + by}))


def answered_again(session: Session) -> None:
    bump(session, REPEATS)
    session.commit()


def refused(session: Session, status: int, detail: str) -> HTTPException:
    """Count a refusal and build the error for it. Use as:  raise refused(session, 409, "...")
    It commits, so call it only where anything already changed is meant to be kept."""
    bump(session, LATE_CALLS if status == 423 else CONFLICTS)
    session.commit()
    return HTTPException(status, detail)
