"""How other modules say that someone did a thing which counts, without waiting for the count.

A like or a chat message must stay quick, so the totals are counted by a job soon after. However much a
person does within one stretch of time, it is one job. This file imports no other module of the site, so
anything may import it.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.jobs.service import enqueue

REFRESH_JOB = "honours.refresh"
STRETCH = timedelta(minutes=10)
# An action saved in the last moment of a stretch is still there when its job counts.
MARGIN = timedelta(seconds=15)
# Not announced to the workers, so the next sweep takes it: within about a minute.
SOON = timedelta(seconds=1)


async def touched(session: AsyncSession, *people: uuid.UUID) -> None:
    """Asks for a count when the current stretch ends. Call it last before the caller's commit: it holds
    the job's key until then. Everyone an action concerns goes in one call, so that the keys are always
    taken in one order and two actions cannot wait for each other."""
    now = datetime.now(UTC).timestamp()
    stretch = STRETCH.total_seconds()
    slot = int(now // stretch)
    delay = timedelta(seconds=(slot + 1) * stretch - now) + MARGIN
    for user_id in sorted(set(people)):
        key = f"{REFRESH_JOB}:{slot}:{user_id}"
        await enqueue(session, REFRESH_JOB, {"user": str(user_id)}, key, delay)


async def soon(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Asks for a count within about a minute: for what the person looks at right after, such as a work that
    has just come out."""
    key = f"{REFRESH_JOB}:soon:{uuid.uuid4().hex}"
    await enqueue(session, REFRESH_JOB, {"user": str(user_id)}, key, SOON)
