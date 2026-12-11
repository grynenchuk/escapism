from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from redis.asyncio import Redis
from starlette.types import ASGIApp

from app.api.errors import install_error_handlers
from app.api.middleware import RequestContext
from app.api.v1.router import router as v1
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.infrastructure.database import Database
from app.modules.system.router import router as system


def create_api(settings: Settings) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.database = Database(settings.database_url, settings.database_pool_size)
        app.state.redis = Redis.from_url(settings.redis_url, socket_connect_timeout=2, socket_timeout=2)
        try:
            yield
        finally:
            await app.state.redis.aclose()
            await app.state.database.close()

    app = FastAPI(
        title="Escapism API",
        version="1",
        lifespan=lifespan,
        openapi_url="/api/v1/openapi.json" if settings.docs_enabled else None,
        docs_url="/api/v1/docs" if settings.docs_enabled else None,
        redoc_url=None,
    )
    install_error_handlers(app)
    app.include_router(system)
    app.include_router(v1)
    return app


def create_app() -> ASGIApp:
    """What the server runs."""
    settings = get_settings()
    configure_logging(settings.log_level)
    return RequestContext(create_api(settings))
