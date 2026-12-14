"""The API. Run it with:  uvicorn app.main:app"""
import asyncio
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import cors_origin_regex, cors_origins, jwt_secret
from app.db import get_session
from app.inventory import sweep_forever
from app.routes import accounts, auth, booking, ops, profile, rooms, tickets, windows

api = APIRouter(prefix="/api/v1")
api.include_router(auth.router)
api.include_router(accounts.router)
api.include_router(profile.router)
api.include_router(tickets.public)
api.include_router(tickets.mine)
api.include_router(rooms.router)
api.include_router(windows.router)
api.include_router(booking.router)
api.include_router(ops.router)


@api.get("/ping")
async def ping():
    """Is the server awake? It does not touch the database, so a hosting health check that
    calls it every few seconds does not keep a sleeping database awake."""
    return {"status": "ok"}


@api.get("/health")
def health(session: Session = Depends(get_session)):
    """Is the server up, and can it reach the database?"""
    try:
        session.execute(text("select 1"))
    except SQLAlchemyError:
        raise HTTPException(503, "Database unavailable")  # no details: they may hold the address
    return {"status": "ok"}


jwt_secret()  # stop at start-up, not at the first login, if the secret is missing


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Start the hold sweep with the server, and stop it when the server stops."""
    sweeper = asyncio.create_task(sweep_forever())
    yield
    sweeper.cancel()


app = FastAPI(title="CricNgage API", version="1.0.0", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def refused(request: Request, error: RequestValidationError):
    """FastAPI's usual 422, without the "input" part: that part repeats what was sent, and for a
    sign-in it would send a password back."""
    errors = [{k: v for k, v in e.items() if k not in ("input", "ctx")} for e in error.errors()]
    return JSONResponse(status_code=422, content={"detail": jsonable_encoder(errors)})
# Browsers only let a page call another address if that server says so. We name who may call, and
# which headers they may send. No cookies are used: the token travels in the Authorization header.
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_origin_regex=cors_origin_regex(),
    allow_methods=["GET", "POST", "PATCH", "DELETE"],  # PATCH: renaming yourself
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Ops-Key"],
    expose_headers=["Date"],  # the server's time, so the hold countdown is right on any phone
)
app.include_router(api)
