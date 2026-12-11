import asyncio
import uuid
from collections.abc import Sequence

from app.workers.celery_app import celery_app


async def dispatch(job_ids: Sequence[uuid.UUID]) -> None:
    """Sends job IDs to the workers. Celery's client blocks, so it runs outside the event loop."""

    def send() -> None:
        for job_id in job_ids:
            celery_app.send_task("jobs.run", args=[str(job_id)])

    await asyncio.to_thread(send)
