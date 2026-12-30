"""A client for the real application, with job announcements recorded and Google replaced."""

import re
import uuid
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from redis.asyncio import Redis
from sqlalchemy import func, update

from app.api.middleware import RequestContext
from app.core.config import Settings
from app.infrastructure import email
from app.infrastructure.database import Database
from app.main import create_api
from app.modules.achievements.signals import REFRESH_JOB
from app.modules.auth.google import GoogleAccount, GoogleError
from app.modules.jobs.models import Job, JobStatus
from app.modules.jobs.service import JobRunner
from app.modules.users.models import Role
from app.modules.users.permissions import roles_of
from app.modules.users.repository import UserRepository
from app.workers.handlers import HANDLERS

ORIGIN = "https://site.test"
SITE_HEADERS = {"Origin": ORIGIN, "X-Requested-With": "escapism"}
PASSWORD = "довгий пароль 42"


@dataclass
class Announcements:
    sent: list[uuid.UUID] = field(default_factory=list)

    async def __call__(self, job_ids: Sequence[uuid.UUID]) -> None:
        self.sent.extend(job_ids)


@dataclass
class FakeGoogle:
    """Answers as Google would, for whichever account the test sets."""

    person: GoogleAccount | None = None
    seen: dict[str, str] = field(default_factory=dict)

    def authorization_url(self, state: str, challenge: str, redirect_uri: str) -> str:
        self.seen.update(state=state, challenge=challenge, redirect_uri=redirect_uri)
        return f"https://accounts.google.test/auth?state={state}"

    async def account(self, code: str, verifier: str, redirect_uri: str) -> GoogleAccount:
        self.seen.update(code=code, verifier=verifier)
        if self.person is None:
            raise GoogleError("Не вдалося увійти через Google. Спробуй ще раз.")
        return self.person


@dataclass
class World:
    """What a test needs: a client, the database, the jobs it caused and the letters they sent."""

    client: httpx.AsyncClient
    api: FastAPI
    database: Database
    settings: Settings
    announced: Announcements
    google: FakeGoogle

    async def run_jobs(self) -> None:
        runner = JobRunner(self.database, self.announced, HANDLERS)
        while self.announced.sent:
            await runner.run(self.announced.sent.pop(0))

    def last_link(self) -> str:
        """The secret part of the newest link sent by email."""
        assert email.OUTBOX, "no letter was sent"
        return str(re.findall(r"#([\w-]{20,})", email.OUTBOX[-1].body)[-1])

    async def register(
        self, address: str, alias: str = "Леся", client: httpx.AsyncClient | None = None
    ) -> Any:
        body = {"email": address, "password": PASSWORD, "alias": alias, "accept_terms": True}
        response = await (client or self.client).post("/api/v1/auth/register", json=body)
        assert response.status_code == 201, response.text
        return response.json()

    async def grant(self, user_id: str, *roles: Role) -> None:
        async with self.database.session() as session:
            user = await UserRepository(session).get(uuid.UUID(user_id))
            assert user is not None
            UserRepository(session).set_roles(user, {*roles_of(user), *roles}, None)
            await session.commit()

    def other_client(self) -> httpx.AsyncClient:
        """A second browser: its own cookies."""
        return _client(self.client._transport)


def _client(transport: httpx.AsyncBaseTransport) -> httpx.AsyncClient:
    # https, so that Secure cookies are sent back.
    return httpx.AsyncClient(transport=transport, base_url="https://test", headers=SITE_HEADERS)


@pytest.fixture
async def world(settings: Settings, database: Database, tmp_path: Path) -> AsyncIterator[World]:
    settings = settings.model_copy(update={"media_dir": tmp_path})
    async with Redis.from_url(settings.redis_url) as redis:
        await redis.flushdb()
    email.OUTBOX.clear()
    announced, google = Announcements(), FakeGoogle()
    api = create_api(settings, dispatch=announced, google=google)
    transport = httpx.ASGITransport(RequestContext(api), raise_app_exceptions=False)
    async with api.router.lifespan_context(api), _client(transport) as client:
        yield World(client, api, database, settings, announced, google)


async def count_now(world: World) -> int:
    """Runs the waiting counts as if their time had come."""
    async with world.database.session() as session:
        due = (
            update(Job)
            .where(Job.kind == REFRESH_JOB, Job.status == JobStatus.PENDING)
            # A new key: in life the next stretch has one of its own, and here it may be the same.
            .values(run_after=func.now(), dedupe_key=func.concat(Job.dedupe_key, ":", func.gen_random_uuid()))
            .returning(Job.id)
        )
        found = list(await session.scalars(due))
        await session.commit()
    world.announced.sent.extend(found)
    await world.run_jobs()
    return len(found)
