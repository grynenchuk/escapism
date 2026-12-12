"""HTTP for health checks."""

from fastapi import APIRouter, Response

from app.api.dependencies import DatabaseDep, RedisDep
from app.modules.system import service
from app.modules.system.schemas import Live, Readiness

router = APIRouter(prefix="/health", tags=["health"])


@router.get("/live")
async def live() -> Live:
    """The process answers. Ignores dependencies, so an outage does not restart every container."""
    return Live(status="ok")


@router.get("/ready", responses={503: {"model": Readiness}})
async def ready(response: Response, database: DatabaseDep, redis: RedisDep) -> Readiness:
    """The API can serve requests. Used by load balancers and monitoring."""
    health = await service.health(database, redis)
    if not health.ready:
        response.status_code = 503
    return Readiness.of(health)
