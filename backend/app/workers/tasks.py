"""Celery entry points. Each worker process keeps one event loop and one connection pool."""

import asyncio
import uuid
from dataclasses import dataclass

from celery.signals import worker_process_init, worker_process_shutdown
from redis.asyncio import Redis

from app.core.config import get_settings
from app.infrastructure.database import Database
from app.modules.analytics import diagnostics
from app.modules.duels import weekly
from app.modules.jobs.service import JobRunner
from app.modules.showcase import service as showcase
from app.modules.spotlight import service as spotlight
from app.modules.system import alerts
from app.workers.celery_app import celery_app
from app.workers.dispatch import dispatch
from app.workers.handlers import HANDLERS


@dataclass
class _Process:
    loop: asyncio.Runner
    jobs: JobRunner


_process: _Process | None = None


@worker_process_init.connect
def _start(**_: object) -> None:
    global _process
    database = Database(get_settings().database_url, pool_size=1)
    _process = _Process(asyncio.Runner(), JobRunner(database, dispatch, HANDLERS))


@worker_process_shutdown.connect
def _stop(**_: object) -> None:
    if _process:
        _process.loop.run(_process.jobs.database.close())
        _process.loop.close()


def _current() -> _Process:
    if _process is None:
        raise RuntimeError("tasks run only inside a worker process")
    return _process


@celery_app.task(name="jobs.run")
def run_job(job_id: str) -> None:
    process = _current()
    process.loop.run(process.jobs.run(uuid.UUID(job_id)))


@celery_app.task(name="jobs.sweep")
def sweep_jobs() -> None:
    process = _current()
    process.loop.run(process.jobs.sweep())
    process.loop.run(_beat())


async def _beat() -> None:
    # A client of its own: the sweep is rare enough, and nothing has to be closed at shutdown.
    async with Redis.from_url(get_settings().redis_url) as redis:
        await alerts.beat(redis)


async def _watch(database: Database) -> None:
    settings = get_settings()
    async with Redis.from_url(settings.redis_url) as redis, database.session() as session:
        await alerts.watch(session, redis, settings.media_dir)


@celery_app.task(name="system.watch")
def watch_system() -> None:
    process = _current()
    process.loop.run(_watch(process.jobs.database))


async def _purge(database: Database) -> None:
    async with database.session() as session:
        await diagnostics.purge(session)
        await session.commit()


@celery_app.task(name="diagnostics.purge")
def purge_diagnostics() -> None:
    process = _current()
    process.loop.run(_purge(process.jobs.database))


async def _decide_showcase(database: Database) -> None:
    async with database.session() as session:
        await showcase.decide_due(session)


@celery_app.task(name="showcase.decide")
def decide_showcase() -> None:
    process = _current()
    process.loop.run(_decide_showcase(process.jobs.database))


async def _decide_spotlight(database: Database) -> None:
    async with database.session() as session:
        await spotlight.decide(session)


@celery_app.task(name="spotlight.decide")
def decide_spotlight() -> None:
    process = _current()
    process.loop.run(_decide_spotlight(process.jobs.database))


async def _turn_duel_week(database: Database) -> None:
    async with database.session() as session:
        await weekly.turn(session)


@celery_app.task(name="duels.turn_week")
def turn_duel_week() -> None:
    process = _current()
    process.loop.run(_turn_duel_week(process.jobs.database))
