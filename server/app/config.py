"""Settings come from environment variables only. Nothing secret is written in the code or printed."""
import os

# A guest token is short-lived. While it is still valid the web app can swap it for a new one,
# so a user stays the same person through a long match, but never for longer than SESSION_HOURS.
TOKEN_MINUTES = 60
SESSION_HOURS = 24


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


# a web page on your own computer, on any port
LOCAL_ORIGINS = r"^http://(localhost|127\.0\.0\.1)(:\d+)?$"


def cors_origins() -> list[str]:
    """The other web addresses allowed to call this server from a browser, for example the
    Vercel site. CORS_ORIGINS is a comma-separated list. It is not a secret."""
    listed = os.environ.get("CORS_ORIGINS", "")
    return [origin.strip().rstrip("/") for origin in listed.split(",") if origin.strip()]


def database_url() -> str:
    return _required("DATABASE_URL")


def jwt_secret() -> str:
    secret = _required("JWT_SECRET")
    if len(secret) < 32:
        raise RuntimeError("JWT_SECRET must be at least 32 characters long")
    return secret
