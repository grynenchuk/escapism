"""Whether the API can serve requests."""

import asyncio
import logging
from collections.abc import Awaitable
from dataclasses import dataclass

from redis.asyncio import Redis

from app.infrastructure.database import Database
from app.modules.system.schemas import State

logger = logging.getLogger(__name__)

CHECK_TIMEOUT = 3


@dataclass(frozen=True)
class Health:
    database: State
    redis: State

    @property
    def ready(self) -> bool:
        # Without Redis, jobs wait in the database and pages still work, so Redis does not decide readiness.
        return self.database == "ok"


async def health(database: Database, redis: Redis) -> Health:
    database_state, redis_state = await asyncio.gather(
        _check("database", database.ping()), _check("redis", redis.ping())
    )
    return Health(database=database_state, redis=redis_state)


async def _check(name: str, probe: Awaitable[object]) -> State:
    try:
        async with asyncio.timeout(CHECK_TIMEOUT):
            await probe
    except Exception:
        logger.warning("health check failed", exc_info=True, extra={"data": {"dependency": name}})
        return "failed"
    return "ok"
