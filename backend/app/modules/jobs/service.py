"""The job queue.

PostgreSQL holds the truth and Celery only carries job IDs. If Redis is down or loses its data, `sweep` finds
the waiting jobs again. A job may start late, but it is not lost.
"""

import asyncio
import logging
import uuid
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFound
from app.infrastructure.database import Database
from app.modules.audit import service as audit
from app.modules.jobs.models import Job
from app.modules.jobs.repository import JobRepository
from app.modules.users.models import User

logger = logging.getLogger(__name__)

MAX_ATTEMPTS = 5
JOB_TIMEOUT = timedelta(minutes=9)
# Longer than Celery's hard limit, so a job taken away from a worker is certainly no longer running there.
ABANDONED_AFTER = timedelta(minutes=15)
SWEEP_BATCH = 500

# A handler works in the session it is given and must not commit: its changes and the job's success are one
# transaction. It returns a short summary for the admin panel.
Handler = Callable[[AsyncSession, dict[str, Any]], Awaitable[str | None]]
Dispatch = Callable[[Sequence[uuid.UUID]], Awaitable[None]]


def backoff(attempt: int) -> timedelta:
    """1, 4, 16, 64 minutes."""
    return timedelta(minutes=4 ** (attempt - 1))


async def enqueue(
    session: AsyncSession,
    kind: str,
    payload: dict[str, Any],
    dedupe_key: str,
    delay: timedelta = timedelta(0),
) -> bool:
    """Records work in the caller's transaction; `commit` announces it. False if it was already requested."""
    job_id = await JobRepository(session).add(kind, payload, dedupe_key, delay)
    if job_id is None:
        return False
    if not delay:
        session.info.setdefault("announce", []).append(job_id)
    return True


async def commit(session: AsyncSession, dispatch: Dispatch) -> None:
    """Commits, then tells the workers. A failed announcement is not an error: the sweep repeats it."""
    await session.commit()
    if job_ids := session.info.pop("announce", None):
        try:
            await dispatch(job_ids)
        except Exception:
            logger.warning("jobs saved but not announced", exc_info=True, extra={"data": {"jobs": job_ids}})


async def dead(session: AsyncSession, limit: int) -> tuple[Sequence[Job], int]:
    return await JobRepository(session).dead(limit)


async def dead_count(session: AsyncSession) -> int:
    return (await JobRepository(session).dead(0))[1]


async def pending_count(session: AsyncSession) -> int:
    return await JobRepository(session).pending_count()


async def revive(session: AsyncSession, dispatch: Dispatch, actor: User, job_id: uuid.UUID) -> None:
    """Gives a buried job another set of attempts. The caller has checked `jobs.manage`."""
    kind = await JobRepository(session).revive(job_id)
    if kind is None:
        raise NotFound("Невдалу задачу не знайдено.")
    audit.record(session, actor, "job.retry", "job", job_id, kind)
    session.info.setdefault("announce", []).append(job_id)
    await commit(session, dispatch)


@dataclass
class JobRunner:
    database: Database
    dispatch: Dispatch
    handlers: dict[str, Handler] = field(default_factory=dict)

    async def run(self, job_id: uuid.UUID) -> None:
        async with self.database.session() as session:
            job = await JobRepository(session).claim(job_id)
            await session.commit()
        if job is None:  # finished, not due yet, or taken by another worker
            return

        try:
            async with asyncio.timeout(JOB_TIMEOUT.total_seconds()), self.database.session() as session:
                result = await self._handler(job)(session, job.payload)
                if await JobRepository(session).succeed(job, result):
                    await commit(session, self.dispatch)
        except Exception as error:
            await self._fail(job, error)

    def _handler(self, job: Job) -> Handler:
        if job.kind not in self.handlers:
            raise LookupError(f"no handler for job kind {job.kind!r}")
        return self.handlers[job.kind]

    async def _fail(self, job: Job, error: Exception) -> None:
        message = f"{type(error).__name__}: {error}"[:1000]
        final = job.attempts >= MAX_ATTEMPTS
        logger.error(
            "job failed",
            exc_info=error,
            extra={"data": {"job": job.id, "kind": job.kind, "attempt": job.attempts, "final": final}},
        )
        async with self.database.session() as session:
            jobs = JobRepository(session)
            if final:
                await jobs.bury(job, message)
            else:
                await jobs.retry(job, message, backoff(job.attempts))
            await session.commit()

    async def sweep(self) -> int:
        """Announces everything that is due. Announcing a job twice is harmless: only one claim succeeds."""
        async with self.database.session() as session:
            jobs = JobRepository(session)
            await jobs.release_abandoned(ABANDONED_AFTER, MAX_ATTEMPTS)
            await session.commit()
            due = await jobs.due(SWEEP_BATCH)
        if due:
            await self.dispatch(due)
        return len(due)
