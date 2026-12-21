import uuid
from collections.abc import Sequence
from datetime import timedelta
from typing import Any

from sqlalchemy import case, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.jobs.models import Job, JobStatus


class JobRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def add(
        self, kind: str, payload: dict[str, Any], dedupe_key: str, delay: timedelta
    ) -> uuid.UUID | None:
        """Returns None when this work was already requested."""
        return await self.session.scalar(
            insert(Job)
            .values(kind=kind, payload=payload, dedupe_key=dedupe_key, run_after=func.now() + delay)
            .on_conflict_do_nothing(index_elements=[Job.dedupe_key])
            .returning(Job.id)
        )

    async def claim(self, job_id: uuid.UUID) -> Job | None:
        """Of several workers asking for the same job, one gets it."""
        return await self.session.scalar(
            update(Job)
            .where(Job.id == job_id, Job.status == JobStatus.PENDING, Job.run_after <= func.now())
            .values(status=JobStatus.RUNNING, attempts=Job.attempts + 1, started_at=func.now())
            .returning(Job)
        )

    async def succeed(self, job: Job, result: str | None) -> bool:
        return await self._finish(
            job, status=JobStatus.SUCCEEDED, result=result, last_error=None, finished_at=func.now()
        )

    async def retry(self, job: Job, error: str, delay: timedelta) -> bool:
        return await self._finish(
            job, status=JobStatus.PENDING, last_error=error, run_after=func.now() + delay
        )

    async def bury(self, job: Job, error: str) -> bool:
        return await self._finish(job, status=JobStatus.DEAD, last_error=error, finished_at=func.now())

    async def _finish(self, job: Job, **values: Any) -> bool:
        """False if the attempt was taken away meanwhile, because it ran for too long."""
        done = await self.session.scalar(
            update(Job)
            .where(Job.id == job.id, Job.status == JobStatus.RUNNING, Job.attempts == job.attempts)
            .values(**values)
            .returning(Job.id)
            .execution_options(synchronize_session=False)
        )
        return done is not None

    async def release_abandoned(self, older_than: timedelta, max_attempts: int) -> int:
        """Jobs whose worker died. Those out of attempts are buried, the rest become due again."""
        exhausted = Job.attempts >= max_attempts
        released = await self.session.scalars(
            update(Job)
            .where(Job.status == JobStatus.RUNNING, Job.started_at < func.now() - older_than)
            .values(
                status=case((exhausted, JobStatus.DEAD.value), else_=JobStatus.PENDING.value),
                finished_at=case((exhausted, func.now()), else_=None),
                last_error="The worker stopped before finishing.",
            )
            .returning(Job.id)
            .execution_options(synchronize_session=False)
        )
        return len(released.all())

    async def dead(self, limit: int) -> tuple[Sequence[Job], int]:
        where = Job.status == JobStatus.DEAD
        total = await self.session.scalar(select(func.count()).select_from(Job).where(where)) or 0
        found = await self.session.scalars(
            select(Job).where(where).order_by(Job.created_at.desc()).limit(limit)
        )
        return found.all(), total

    async def pending_count(self) -> int:
        waiting = Job.status.in_([JobStatus.PENDING, JobStatus.RUNNING])
        return await self.session.scalar(select(func.count()).select_from(Job).where(waiting)) or 0

    async def revive(self, job_id: uuid.UUID) -> str | None:
        """The kind of the job made due again, or None if it was not dead."""
        kind: str | None = await self.session.scalar(
            update(Job)
            .where(Job.id == job_id, Job.status == JobStatus.DEAD)
            .values(status=JobStatus.PENDING, attempts=0, run_after=func.now(), finished_at=None)
            .returning(Job.kind)
            .execution_options(synchronize_session=False)
        )
        return kind

    async def due(self, limit: int) -> Sequence[uuid.UUID]:
        found = await self.session.scalars(
            select(Job.id)
            .where(Job.status == JobStatus.PENDING, Job.run_after <= func.now())
            .order_by(Job.run_after)
            .limit(limit)
        )
        return found.all()
