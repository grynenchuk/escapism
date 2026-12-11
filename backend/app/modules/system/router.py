import asyncio
import logging
from collections.abc import Awaitable

from fastapi import APIRouter, Response

from app.api.dependencies import DatabaseDep, RedisDep
from app.modules.system.schemas import Live, Readiness, State

router = APIRouter(prefix="/health", tags=["health"])
logger = logging.getLogger(__name__)

CHECK_TIMEOUT = 3


@router.get("/live")
async def live() -> Live:
    """The process answers. Ignores dependencies, so an outage does not restart every container."""
    return Live(status="ok")


@router.get("/ready", responses={503: {"model": Readiness}})
async def ready(response: Response, database: DatabaseDep, redis: RedisDep) -> Readiness:
    """The API can serve requests. Used by load balancers and monitoring."""
    database_state, redis_state = await asyncio.gather(
        _check("database", database.ping()), _check("redis", redis.ping())
    )
    # Without Redis, jobs wait in the database and pages still work, so it does not decide the overall status.
    if database_state == "failed":
        response.status_code = 503
    return Readiness(status=database_state, database=database_state, redis=redis_state)


async def _check(name: str, probe: Awaitable[object]) -> State:
    try:
        async with asyncio.timeout(CHECK_TIMEOUT):
            await probe
    except Exception:
        logger.warning("health check failed", exc_info=True, extra={"data": {"dependency": name}})
        return "failed"
    return "ok"
