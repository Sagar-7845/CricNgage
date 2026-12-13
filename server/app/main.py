"""The API. Run it with:  uvicorn app.main:app"""
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import jwt_secret
from app.db import get_session
from app.routes import auth, rooms, windows

api = APIRouter(prefix="/api/v1")
api.include_router(auth.router)
api.include_router(rooms.router)
api.include_router(windows.router)


@api.get("/health")
def health(session: Session = Depends(get_session)):
    """Is the server up, and can it reach the database?"""
    try:
        session.execute(text("select 1"))
    except SQLAlchemyError:
        raise HTTPException(503, "Database unavailable")  # no details: they may hold the address
    return {"status": "ok"}


jwt_secret()  # stop at start-up, not at the first login, if the secret is missing
app = FastAPI(title="CricNgage API", version="1.0.0")
app.include_router(api)
