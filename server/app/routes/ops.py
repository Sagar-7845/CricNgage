"""The "Under the hood" endpoints. Each needs the OPS_KEY setting in the X-Ops-Key header."""
import hmac

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import lab
from app.checks import room_checks, tier_checks
from app.config import ops_key
from app.counters import NAMES
from app.db import get_session
from app.models import Counter
from app.schemas import LabIn


def require_ops_key(x_ops_key: str = Header(default="", max_length=200)) -> None:
    key = ops_key()
    if not key:
        raise HTTPException(404, "Not found")  # switched off: behave as if it does not exist
    # compare_digest takes the same time however many characters match, so timing gives nothing away
    if not hmac.compare_digest(x_ops_key.encode(), key.encode()):
        raise HTTPException(403, "Wrong key")


router = APIRouter(prefix="/ops", dependencies=[Depends(require_ops_key)])


@router.post("/lab")
async def run_lab(body: LabIn | None = None):
    if lab.running.locked():
        raise HTTPException(409, "A lab run is already in progress")
    return await lab.run_lab((body or LabIn()).attempts)


@router.get("/counters")
def counters(session: Session = Depends(get_session)):
    saved = dict(session.execute(select(Counter.name, Counter.value)).all())
    return {name: saved.get(name, 0) for name in NAMES}


@router.get("/checks")
def checks(session: Session = Depends(get_session)):
    return {"tiers": tier_checks(session), "rooms": room_checks(session)}
