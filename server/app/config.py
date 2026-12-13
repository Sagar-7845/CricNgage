"""Settings come from environment variables only. Nothing secret is written in the code or printed."""
import os

# A guest token is short-lived: after this you ask for a new one.
TOKEN_MINUTES = 60


def _required(name: str) -> str:
    value = os.environ.get(name, "")
    if not value:
        # name the variable, never its value
        raise RuntimeError(f"Environment variable {name} is not set")
    return value


def database_url() -> str:
    return _required("DATABASE_URL")


def jwt_secret() -> str:
    secret = _required("JWT_SECRET")
    if len(secret) < 32:
        raise RuntimeError("JWT_SECRET must be at least 32 characters long")
    return secret
