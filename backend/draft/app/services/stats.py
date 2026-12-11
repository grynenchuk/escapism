"""View counting. Views gather in Redis and are written in batches, so reading never waits for a write."""

import hashlib
import logging
import uuid
from datetime import datetime
from zoneinfo import ZoneInfo

from redis.exceptions import RedisError, ResponseError
from sqlalchemy.orm import Session

from app.core.redis import get_redis
from app.repositories.system import KYIV, SystemRepository
from app.repositories.works import WorkRepository
from app.services import jobs

log = logging.getLogger(__name__)
PENDING = "views:pending"
WEEK = 7 * 24 * 3600


def record_view(work_id: uuid.UUID, visitor: str) -> None:
    """Counts a visitor once per work and day. `visitor` is hashed with the date and kept for one day."""
    day = datetime.now(ZoneInfo(KYIV)).date().isoformat()
    digest = hashlib.sha256(f"{day}:{visitor}".encode()).hexdigest()[:24]
    try:
        redis = get_redis()
        if redis.set(f"views:seen:{day}:{work_id}:{digest}", 1, nx=True, ex=86400):
            redis.hincrby(PENDING, f"{day}:{work_id}", 1)
    except RedisError:
        log.warning("view not counted: redis unavailable")


def flush_views(db: Session) -> bool:
    """Sets the gathered counts aside as one batch. The batch is applied by a job, which runs to completion
    exactly once, so a crash cannot count it twice."""
    batch = uuid.uuid4().hex
    try:
        get_redis().rename(PENDING, f"views:batch:{batch}")
    except ResponseError:
        return False  # nothing gathered
    get_redis().expire(f"views:batch:{batch}", WEEK)
    jobs.enqueue(db, "apply_views", {"batch": batch}, batch)
    return True


def apply_views(db: Session, batch: str) -> int:
    works, system, total = WorkRepository(db), SystemRepository(db), 0
    for field, count in get_redis().hgetall(f"views:batch:{batch}").items():
        day, work_id = field.split(":", 1)
        if works.add_views(uuid.UUID(work_id), int(count)):  # the work may have been deleted
            system.add_daily_views(uuid.UUID(work_id), day, int(count))
            total += int(count)
    return total
