"""Settings come from environment variables only. Nothing secret is written in the code or printed."""
import os
import re

from sqlalchemy.engine import make_url

# A guest token is short-lived. While it is still valid the web app can swap it for a new one,
# so a user stays the same person through a long match, but never for longer than SESSION_HOURS.
TOKEN_MINUTES = 60
SESSION_HOURS = 24

# shortest OPS_KEY that switches the "Under the hood" endpoints on
OPS_KEY_LENGTH = 16

# Sign-in protection (app/accounts.py). Failed sign-ins are counted in the database, per username
# and per IP address, within a window; reaching the limit locks that username or address.
LOGIN_WINDOW_MINUTES = 15
LOGIN_LOCK_MINUTES = 15
LOGIN_MAX_FAILURES_PER_USERNAME = 5
# higher, because many people can share one address (a college or office network)
LOGIN_MAX_FAILURES_PER_IP = 20


def _positive(name: str, default: int, kind=float):
    value = kind(os.environ.get(name) or default)
    if value <= 0:
        raise RuntimeError(f"{name} must be more than 0")
    return value


def hold_seconds() -> float:
    """How long places stay set aside before they go back on sale."""
    return _positive("HOLD_SECONDS", 300)


def sweep_seconds() -> float:
    """How often the background sweep looks for expired holds."""
    return _positive("SWEEP_SECONDS", 10)


def max_active_holds() -> int:
    """How many unpaid holds one person may have at the same time."""
    return _positive("MAX_ACTIVE_HOLDS", 2, int)


def pool_size() -> int:
    """How many database connections this server keeps. Small, to suit a free database."""
    return _positive("DB_POOL_SIZE", 5, int)


def ops_key() -> str:
    """The password for the "Under the hood" page. Empty or short means the page is switched off."""
    key = os.environ.get("OPS_KEY", "")
    return key if len(key) >= OPS_KEY_LENGTH else ""


def _required(name: str) -> str:
    value = os.environ.get(name, "")
    if not value:
        # name the variable, never its value
        raise RuntimeError(f"Environment variable {name} is not set")
    return value


# a web page on your own computer, on any port
LOCAL_ORIGINS = r"^http://(localhost|127\.0\.0\.1)(:\d+)?$"


def _listed_origins() -> list[str]:
    listed = os.environ.get("CORS_ORIGINS", "")
    return [origin.strip().rstrip("/") for origin in listed.split(",") if origin.strip()]


def cors_origins() -> list[str]:
    """The other web addresses allowed to call this server from a browser, for example the
    Vercel site. CORS_ORIGINS is a comma-separated list. It is not a secret."""
    return [origin for origin in _listed_origins() if "*" not in origin]


def cors_origin_regex() -> str:
    """Localhost, plus any address in CORS_ORIGINS that has a * in it, for Vercel preview sites:
    https://cricngage-*-myteam.vercel.app. A * stands for letters, digits and dashes, never a dot,
    so it cannot reach into another domain."""
    patterns = [LOCAL_ORIGINS]
    for origin in _listed_origins():
        if "*" in origin:
            if not origin.startswith("https://") or origin.count(".") < 2:
                raise RuntimeError("A * in CORS_ORIGINS needs https:// and a full domain")
            patterns.append("^" + re.escape(origin).replace(r"\*", "[a-z0-9-]+") + "$")
    return "|".join(patterns)


def database_url() -> str:
    """DATABASE_URL, tidied up so a connection string copied from Neon works as it is."""
    url = make_url(_required("DATABASE_URL"))
    # "postgresql://" would make SQLAlchemy look for the older driver: name ours (psycopg 3)
    if url.drivername in ("postgres", "postgresql"):
        url = url.set(drivername="postgresql+psycopg")
    # Neon only accepts encrypted (SSL) connections: ask for it if the string does not
    if (url.host or "").endswith(".neon.tech") and "sslmode" not in url.query:
        url = url.update_query_dict({"sslmode": "require"})
    return url.render_as_string(hide_password=False)


def connect_args() -> dict:
    """Extra settings for the database driver.
    Neon's "pooled" address (it has -pooler in it) goes through PgBouncer, which gives each
    transaction to whichever server connection is free. Turning prepared statements off there
    means nothing depends on getting the same connection twice."""
    host = make_url(database_url()).host or ""
    return {"prepare_threshold": None} if "-pooler." in host else {}


def jwt_secret() -> str:
    secret = _required("JWT_SECRET")
    if len(secret) < 32:
        raise RuntimeError("JWT_SECRET must be at least 32 characters long")
    return secret
