"""Settings come from environment variables only. Nothing secret is written in the code or printed."""
import os

# A guest token is short-lived: after this you ask for a new one.
TOKEN_MINUTES = 60


def _seconds(name: str, default: int) -> float:
    value = float(os.environ.get(name) or default)
    if value <= 0:
        raise RuntimeError(f"{name} must be more than 0")
    return value


def hold_seconds() -> float:
    """How long places stay set aside before they go back on sale."""
    return _seconds("HOLD_SECONDS", 300)


def sweep_seconds() -> float:
    """How often the background sweep looks for expired holds."""
    return _seconds("SWEEP_SECONDS", 10)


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
