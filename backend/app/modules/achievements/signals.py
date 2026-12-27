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


async def touched(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Asks for a count when the current stretch ends. Call it last before the caller's commit: it holds
    the job's key until then."""
    now = datetime.now(UTC).timestamp()
    stretch = STRETCH.total_seconds()
    slot = int(now // stretch)
    delay = timedelta(seconds=(slot + 1) * stretch - now) + MARGIN
    await enqueue(session, REFRESH_JOB, {"user": str(user_id)}, f"{REFRESH_JOB}:{slot}:{user_id}", delay)
