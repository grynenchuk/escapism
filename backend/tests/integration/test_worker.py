"""Starts a real Celery worker against real Redis. Stand-ins cannot show that the two work together."""

import asyncio
import subprocess
import sys
from collections.abc import Iterator

import pytest
from redis import Redis
from sqlalchemy import select

from app.core.config import Settings
from app.infrastructure.database import Database
from app.modules.jobs.models import Job
from app.modules.jobs.service import commit, enqueue
from app.workers.dispatch import dispatch


@pytest.fixture
def worker(settings: Settings, migrated: None) -> Iterator[None]:
    with Redis.from_url(settings.redis_url) as redis:
        redis.flushdb()
    command = [sys.executable, "-m", "celery", "-A", "app.workers.celery_app", "worker", "--concurrency", "1"]
    process = subprocess.Popen(command)
    yield
    process.terminate()
    assert process.wait(timeout=20) == 0


async def test_announced_job_reaches_a_worker(worker: None, database: Database) -> None:
    async with database.session() as session:
        await enqueue(session, "unknown", {}, "worker:1")
        await commit(session, dispatch)

    async with asyncio.timeout(30):
        while not (error := await last_error(database)):  # noqa: ASYNC110 (another process writes it)
            await asyncio.sleep(0.2)
    # No handlers exist yet. This error is written by the worker, which proves the whole path.
    assert "no handler for job kind 'unknown'" in error


async def last_error(database: Database) -> str | None:
    async with database.session() as session:
        return await session.scalar(select(Job.last_error))
