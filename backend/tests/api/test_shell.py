"""What every endpoint shares: health, errors, headers. Uses throwaway routes until Phase 2 adds real ones."""

from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager

import httpx
import pytest
from fastapi import FastAPI
from pydantic import BaseModel, Field

from app.api.middleware import RequestContext
from app.core.config import Environment, Settings
from app.core.errors import Conflict
from app.main import create_api

Connect = Callable[..., AbstractAsyncContextManager[httpx.AsyncClient]]


class Example(BaseModel):
    title: str = Field(min_length=2)


def add_routes(api: FastAPI) -> None:
    @api.post("/api/v1/example")
    async def example(body: Example) -> Example:
        return body

    @api.get("/api/v1/conflict")
    async def conflict() -> None:
        raise Conflict("Вже існує.", "already_exists")

    @api.get("/api/v1/crash")
    async def crash() -> None:
        raise RuntimeError("secret detail")


@pytest.fixture
def connect(settings: Settings) -> Connect:
    @asynccontextmanager
    async def open_client(**changes: object) -> AsyncIterator[httpx.AsyncClient]:
        api = create_api(settings.model_copy(update=changes))
        add_routes(api)
        transport = httpx.ASGITransport(RequestContext(api), raise_app_exceptions=False)
        async with (
            api.router.lifespan_context(api),
            httpx.AsyncClient(transport=transport, base_url="http://test") as client,
        ):
            yield client

    return open_client


async def test_ready_when_everything_answers(connect: Connect, migrated: None) -> None:
    async with connect() as client:
        response = await client.get("/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok", "redis": "ok"}


async def test_not_ready_without_the_database_but_still_alive(connect: Connect) -> None:
    async with connect(database_url="postgresql+psycopg://nobody@127.0.0.1:1/none") as client:
        ready, live = await client.get("/health/ready"), await client.get("/health/live")
    assert ready.status_code == 503
    assert ready.json()["database"] == "failed"
    assert live.status_code == 200


async def test_redis_outage_is_reported_without_taking_the_site_down(
    connect: Connect, migrated: None
) -> None:
    async with connect(redis_url="redis://127.0.0.1:1") as client:
        response = await client.get("/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok", "redis": "failed"}


async def test_service_error_keeps_its_code_and_message(connect: Connect) -> None:
    async with connect() as client:
        response = await client.get("/api/v1/conflict")
    assert response.status_code == 409
    error = response.json()["error"]
    assert (error["code"], error["message"]) == ("already_exists", "Вже існує.")
    assert error["request_id"] == response.headers["x-request-id"]


async def test_invalid_input_names_the_fields(connect: Connect) -> None:
    async with connect() as client:
        missing = await client.post("/api/v1/example", json={})
        short = await client.post("/api/v1/example", json={"title": "а"})
        unreadable = await client.post("/api/v1/example", content="{")
    assert missing.status_code == short.status_code == unreadable.status_code == 422
    assert missing.json()["error"]["fields"] == {"title": "Заповни це поле."}
    assert short.json()["error"]["fields"] == {"title": "Закороткий текст."}
    assert unreadable.json()["error"]["code"] == "invalid"


async def test_unknown_address_and_method_use_the_same_format(connect: Connect) -> None:
    async with connect() as client:
        missing, wrong = await client.get("/api/v1/nothing"), await client.delete("/api/v1/conflict")
    assert (missing.status_code, missing.json()["error"]["code"]) == (404, "not_found")
    assert (wrong.status_code, wrong.json()["error"]["code"]) == (405, "method_not_allowed")
    assert wrong.headers["allow"] == "GET"


async def test_crash_reveals_nothing(connect: Connect) -> None:
    async with connect() as client:
        response = await client.get("/api/v1/crash")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal"
    assert "secret detail" not in response.text
    assert response.headers["x-request-id"]


async def test_shared_headers(connect: Connect) -> None:
    async with connect() as client:
        given = await client.get("/api/v1/conflict", headers={"X-Request-ID": "from-nginx-1"})
        forged = await client.get("/api/v1/conflict", headers={"X-Request-ID": 'x" injected'})
    assert given.headers["x-request-id"] == "from-nginx-1"
    assert "injected" not in forged.headers["x-request-id"]
    assert given.headers["x-content-type-options"] == "nosniff"
    assert given.headers["cache-control"] == "no-store"


async def test_api_documentation_is_hidden_in_production(connect: Connect) -> None:
    async with connect(environment=Environment.PRODUCTION) as client:
        hidden = await client.get("/api/v1/openapi.json")
    async with connect() as client:
        shown = await client.get("/api/v1/openapi.json")
    assert (hidden.status_code, shown.status_code) == (404, 200)
