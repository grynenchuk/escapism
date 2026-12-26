import uuid
from collections.abc import AsyncIterator, Sequence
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
from app.modules.auth.google import Google, GoogleClient
from app.modules.jobs.service import Dispatch
from app.modules.publications.router import files
from app.modules.seo.router import router as seo
from app.modules.seo.shell import Shell
from app.modules.system import errorlog
from app.modules.system.router import router as system


async def celery_dispatch(job_ids: Sequence[uuid.UUID]) -> None:
    # Imported on first use: Celery reads its settings when imported, and exporting the API document has none.
    from app.workers.dispatch import dispatch

    await dispatch(job_ids)


def create_api(
    settings: Settings, dispatch: Dispatch = celery_dispatch, google: Google | None = None
) -> FastAPI:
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
    app.state.settings = settings
    app.state.dispatch = dispatch
    if google is None and settings.google_enabled:
        google = GoogleClient(settings.google_client_id, settings.google_client_secret)
    app.state.google = google
    app.state.shell = Shell()
    install_error_handlers(app)
    app.include_router(system)
    app.include_router(v1)
    app.include_router(seo)
    app.include_router(files)
    return app


def create_app() -> ASGIApp:
    """What the server runs."""
    settings = get_settings()
    configure_logging(settings.log_level)
    errorlog.install(settings.redis_url)
    return RequestContext(create_api(settings))
