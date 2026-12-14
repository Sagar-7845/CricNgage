"""Settings used when the server is hosted: the database address, the pool and CORS."""
import re

import pytest

from app import config
from app.db import get_engine

NEON = "postgresql://user:p%40ss@ep-cool-name-123456.ap-southeast-1.aws.neon.tech/db"
POOLED = NEON.replace("123456.", "123456-pooler.")


def test_a_neon_string_works_as_it_is_copied(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", NEON)

    url = config.database_url()

    assert url.startswith("postgresql+psycopg://")  # the driver we install
    assert "sslmode=require" in url
    assert "p%40ss" in url  # a password with symbols survives


def test_neons_own_ssl_settings_are_kept(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", NEON + "?sslmode=verify-full&channel_binding=require")

    url = config.database_url()

    assert "sslmode=verify-full" in url and "channel_binding=require" in url and "sslmode=require" not in url


def test_a_local_database_is_not_forced_to_use_ssl(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://u:p@127.0.0.1:5433/db")
    assert "sslmode" not in config.database_url()


def test_prepared_statements_are_off_only_behind_neons_pooler(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", NEON)
    assert config.connect_args() == {}
    monkeypatch.setenv("DATABASE_URL", POOLED)
    assert config.connect_args() == {"prepare_threshold": None}


def test_the_pool_is_small_and_can_be_changed(monkeypatch):
    assert get_engine().pool.size() == 5
    monkeypatch.setenv("DB_POOL_SIZE", "9")
    assert config.pool_size() == 9
    monkeypatch.setenv("DB_POOL_SIZE", "0")
    with pytest.raises(RuntimeError):
        config.pool_size()


def test_a_star_in_cors_origins_matches_preview_sites_only(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://site.vercel.app, https://site-*-team.vercel.app/")
    pattern = config.cors_origin_regex()

    assert config.cors_origins() == ["https://site.vercel.app"]
    for allowed in ("https://site-git-main-team.vercel.app", "http://localhost:5173"):
        assert re.fullmatch(pattern, allowed)
    for refused in ("https://site-evil.com-team.vercel.app", "https://site-x-other.vercel.app",
                    "https://site-x-team.vercel.app.evil.com", "http://site-x-team.vercel.app"):
        assert not re.fullmatch(pattern, refused)


def test_a_star_that_would_allow_almost_anything_is_refused(monkeypatch):
    for bad in ("*", "https://*.app", "http://site-*.vercel.app"):
        monkeypatch.setenv("CORS_ORIGINS", bad)
        with pytest.raises(RuntimeError):
            config.cors_origin_regex()


def test_ping_answers_without_the_database(client, monkeypatch):
    def broken():
        raise AssertionError("ping must not use the database")

    monkeypatch.setattr("app.db.get_engine", broken)
    assert client.get("/ping").json() == {"status": "ok"}
