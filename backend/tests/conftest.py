import os
from collections.abc import AsyncIterator, Iterator
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from psycopg import sql
from sqlalchemy import make_url, text

from app.core.config import Settings
from app.infrastructure.database import Database

BACKEND = Path(__file__).parents[1]


@pytest.fixture(scope="session")
def settings() -> Settings:
    settings = Settings()
    # Tests empty the tables they use. They never run against a database that is not theirs.
    name = make_url(settings.database_url).database or ""
    assert name.endswith("_test"), f"refusing to run tests against the database {name!r}"
    return settings


@pytest.fixture(scope="session")
def alembic_config() -> Config:
    return Config(BACKEND / "alembic.ini")


@pytest.fixture(scope="session")
def migrated(settings: Settings, alembic_config: Config) -> Iterator[None]:
    """An empty database, brought up to date by the real migrations."""
    url = make_url(settings.database_url)
    server = url.set(drivername="postgresql", database="postgres").render_as_string(hide_password=False)
    name = sql.Identifier(url.database or "")
    with psycopg.connect(server, autocommit=True) as connection:
        connection.execute(sql.SQL("drop database if exists {} with (force)").format(name))
        connection.execute(sql.SQL("create database {}").format(name))
    command.upgrade(alembic_config, "head")
    yield


@pytest.fixture
async def database(settings: Settings, migrated: None) -> AsyncIterator[Database]:
    database = Database(settings.database_url)
    # Migrations put a way to support the site there; tests begin with an empty page.
    async with database.engine.begin() as connection:
        await connection.execute(text("truncate app.support_methods"))
    yield database
    async with database.engine.begin() as connection:
        await connection.execute(
            text(
                "truncate app.jobs, app.audit_log, app.users, app.media_blobs, "
                "app.support_page, app.support_methods, app.social_links, "
                "app.site_decor cascade"
            )
        )
    await database.close()


def pytest_configure() -> None:
    os.environ.setdefault("ESC_ENVIRONMENT", "test")
    os.environ.setdefault("ESC_SECRET_KEY", "test-only-secret-key-not-used-anywhere-else")
    os.environ.setdefault("ESC_SITE_URL", "https://site.test")
    os.environ.setdefault("ESC_ALLOWED_ORIGINS", "https://site.test")
    # Always, whatever .env says: letters of the tests are kept in OUTBOX and never sent.
    os.environ["ESC_SMTP_HOST"] = ""
