import asyncio
import uuid
from collections.abc import Sequence
from datetime import timedelta
from typing import Any

import pytest
from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.database import Database
from app.modules.jobs.models import Job, JobStatus
from app.modules.jobs.service import ABANDONED_AFTER, MAX_ATTEMPTS, JobRunner, commit, enqueue


class Announcements:
    """Stands in for Celery. Records what would have been sent."""

    def __init__(self) -> None:
        self.sent: list[uuid.UUID] = []

    async def __call__(self, job_ids: Sequence[uuid.UUID]) -> None:
        self.sent.extend(job_ids)


async def redis_is_down(job_ids: Sequence[uuid.UUID]) -> None:
    raise ConnectionError("redis is down")


@pytest.fixture
def announced() -> Announcements:
    return Announcements()


async def succeed(session: AsyncSession, payload: dict[str, Any]) -> str:
    return f"hello {payload['name']}"


async def fail(session: AsyncSession, payload: dict[str, Any]) -> None:
    await enqueue(session, "greet", {"name": "nobody"}, "written-before-failure")
    raise ValueError("no luck")


async def add(database: Database, announced: Announcements, kind: str = "greet") -> uuid.UUID:
    async with database.session() as session:
        assert await enqueue(session, kind, {"name": "Леся"}, f"{kind}:1")
        await commit(session, announced)
    return announced.sent[-1]


async def load(database: Database, job_id: uuid.UUID) -> Job:
    async with database.session() as session:
        return (await session.scalars(select(Job).where(Job.id == job_id))).one()


async def test_job_runs_once_and_keeps_its_result(database: Database, announced: Announcements) -> None:
    job_id = await add(database, announced)
    runner = JobRunner(database, announced, {"greet": succeed})
    await runner.run(job_id)
    await runner.run(job_id)  # announced twice

    job = await load(database, job_id)
    assert (job.status, job.attempts, job.result) == (JobStatus.SUCCEEDED, 1, "hello Леся")


async def test_same_work_requested_twice_creates_one_job(
    database: Database, announced: Announcements
) -> None:
    await add(database, announced)
    async with database.session() as session:
        assert not await enqueue(session, "greet", {}, "greet:1")
        await commit(session, announced)
    assert len(announced.sent) == 1


async def test_rolled_back_work_leaves_no_job(database: Database) -> None:
    async with database.session() as session:
        await enqueue(session, "greet", {}, "never")
    async with database.session() as session:
        assert (await session.scalars(select(Job))).all() == []


async def test_job_survives_redis_being_down(database: Database, announced: Announcements) -> None:
    async with database.session() as session:
        await enqueue(session, "greet", {"name": "Леся"}, "greet:1")
        await commit(session, redis_is_down)

    runner = JobRunner(database, announced, {"greet": succeed})
    assert await runner.sweep() == 1
    await runner.run(announced.sent[0])
    assert (await load(database, announced.sent[0])).status == JobStatus.SUCCEEDED


async def test_only_one_worker_gets_a_job(database: Database, announced: Announcements) -> None:
    runs = 0

    async def count(session: AsyncSession, payload: dict[str, Any]) -> None:
        nonlocal runs
        runs += 1
        await asyncio.sleep(0.05)

    job_id = await add(database, announced)
    runner = JobRunner(database, announced, {"greet": count})
    await asyncio.gather(*(runner.run(job_id) for _ in range(5)))
    assert runs == 1


async def test_failed_job_undoes_its_changes_and_waits_to_retry(
    database: Database, announced: Announcements
) -> None:
    job_id = await add(database, announced, "fail")
    runner = JobRunner(database, announced, {"fail": fail})
    await runner.run(job_id)

    job = await load(database, job_id)
    assert (job.status, job.attempts, job.last_error) == (JobStatus.PENDING, 1, "ValueError: no luck")
    assert await runner.sweep() == 0  # not due for another minute
    async with database.session() as session:
        assert len((await session.scalars(select(Job))).all()) == 1


async def test_job_is_buried_after_the_last_attempt(database: Database, announced: Announcements) -> None:
    job_id = await add(database, announced, "fail")
    runner = JobRunner(database, announced, {"fail": fail})
    for _ in range(MAX_ATTEMPTS + 1):
        await runner.run(job_id)
        async with database.session() as session:
            await session.execute(update(Job).values(run_after=text("now()")))
            await session.commit()

    job = await load(database, job_id)
    assert (job.status, job.attempts) == (JobStatus.DEAD, MAX_ATTEMPTS)
    assert await runner.sweep() == 0


async def test_unknown_kind_is_an_error_not_a_silent_success(
    database: Database, announced: Announcements
) -> None:
    job_id = await add(database, announced)
    await JobRunner(database, announced).run(job_id)
    job = await load(database, job_id)
    assert job.status == JobStatus.PENDING
    assert "no handler" in (job.last_error or "")


async def test_job_of_a_dead_worker_is_run_again(database: Database, announced: Announcements) -> None:
    job_id = await add(database, announced)
    long_ago = func.now() - (ABANDONED_AFTER + timedelta(minutes=1))
    async with database.session() as session:
        await session.execute(update(Job).values(status="running", attempts=1, started_at=long_ago))
        await session.commit()

    runner = JobRunner(database, announced, {"greet": succeed})
    assert await runner.sweep() == 1
    await runner.run(job_id)
    job = await load(database, job_id)
    assert (job.status, job.attempts) == (JobStatus.SUCCEEDED, 2)


async def test_attempt_that_was_taken_away_cannot_save_anything(
    database: Database, announced: Announcements
) -> None:
    """A worker that comes back too late must not repeat the effects of the attempt that replaced it."""

    async def replaced_meanwhile(session: AsyncSession, payload: dict[str, Any]) -> None:
        async with database.session() as other:
            await other.execute(update(Job).where(Job.dedupe_key == "slow:1").values(attempts=2))
            await other.commit()
        await enqueue(session, "greet", {}, "effect-of-late-attempt")

    job_id = await add(database, announced, "slow")
    await JobRunner(database, announced, {"slow": replaced_meanwhile}).run(job_id)
    async with database.session() as session:
        assert (await session.scalars(select(Job.dedupe_key))).all() == ["slow:1"]
    assert (await load(database, job_id)).status == JobStatus.RUNNING
