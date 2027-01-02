"""What the site's own pages report: which section was opened, which works were
seen on their cards and how far a text was read.

No cookie is set and no address or browser string is kept: a visitor is the same keyed digest as in
tracking.py, and the browser is reduced to a family and a kind of device.
"""

import re
import uuid
from datetime import datetime
from typing import Annotated, Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.api import rate_limit
from app.api.dependencies import OptionalUserDep, RedisDep, SessionDep, SettingsDep
from app.core.config import Settings
from app.core.errors import NotFound
from app.modules.achievements import service as honours
from app.modules.analytics import diagnostics, tracking
from app.modules.publications import service as publications
from app.modules.users.models import Role, User
from app.modules.users.permissions import RANK, rank_of

router = APIRouter(tags=["analytics"])

# The first part of an address. Anything else is "other": the rest of an address is never stored.
SECTIONS = frozenset(
    """read works authors certificates contests duels events communities community discussions posts messages
chat people discover notifications shop premium auction wallet rewards wheel reader account achievements
appearance author sign-in register""".split()  # noqa: SIM905
)
TABLET = re.compile(r"ipad|tablet|android(?!.*mobile)", re.IGNORECASE)
PHONE = re.compile(r"mobi|iphone|ipod", re.IGNORECASE)
# In this order: most browsers also name the ones they are built on.
BROWSERS = (
    ("Edge", "edg"),
    ("Opera", "opr/"),
    ("Samsung", "samsungbrowser"),
    ("Firefox", "firefox|fxios"),
    ("Chrome", "chrome|crios"),
    ("Safari", "safari"),
)
SOURCE = re.compile(r"[a-z0-9а-яіїєґ._-]{1,80}")


def section_of(path: str) -> str:
    first = path.split("?")[0].strip("/").split("/")[0]
    if not first:
        return "home"
    return first if first in SECTIONS else "other"


def device_of(agent: str) -> str:
    if TABLET.search(agent):
        return "tablet"
    return "phone" if PHONE.search(agent) else "desktop"


def browser_of(agent: str) -> str:
    lowered = agent.lower()
    return next((name for name, mark in BROWSERS if re.search(mark, lowered)), "other")


def source_of(referrer: str, utm_source: str, own_hosts: set[str]) -> str:
    """The campaign's name, or the site the person came from; empty for a direct visit. Only the host of a
    referrer is kept."""
    named = utm_source.strip().lower()
    if named:
        return named if SOURCE.fullmatch(named) else ""
    try:
        host = (urlsplit(referrer).hostname or "").removeprefix("www.")
    except ValueError:
        return ""
    return "" if host in own_hosts or not SOURCE.fullmatch(host) else host


def visitor_of(request: Request, settings: Settings, viewer: User | None) -> tracking.Visitor:
    return tracking.Visitor(
        secret=settings.secret_key,
        address=rate_limit.client_address(request),
        agent=request.headers.get("user-agent", ""),
        user_id=viewer.id if viewer else None,
        staff=viewer is not None and rank_of(viewer) >= RANK[Role.MODERATOR],
    )


def _visitor(request: Request, settings: SettingsDep, viewer: OptionalUserDep) -> tracking.Visitor:
    return visitor_of(request, settings, viewer)


VisitorDep = Annotated[tracking.Visitor, Depends(_visitor)]


class Visit(BaseModel):
    path: str = Field(max_length=300)
    referrer: str = Field("", max_length=2000)
    utm_source: str = Field("", max_length=80)


# The cards a page gathers before it sends them.
MOST_SEEN = 20


class Seen(BaseModel):
    works: list[uuid.UUID] = Field(min_length=1, max_length=MOST_SEEN)


class Reading(BaseModel):
    # The furthest point of the text reached, in percent, and the time it was on screen since the last report.
    depth: int = Field(ge=0, le=100)
    seconds: int = Field(ge=0, le=1800)


class Failure(BaseModel):
    path: str = Field(max_length=300)
    message: str = Field(max_length=2000)
    # The script and line, without the site's address.
    source: str = Field("", max_length=300)


class Timings(BaseModel):
    path: str = Field(max_length=300)
    lcp: int | None = Field(None, ge=0, le=600_000)
    inp: int | None = Field(None, ge=0, le=600_000)
    # A thousand times the layout shift score.
    cls: int | None = Field(None, ge=0, le=100_000)
    ttfb: int | None = Field(None, ge=0, le=600_000)


class Search(BaseModel):
    scope: Literal["catalogue", "people", "events", "contests"]
    query: str = Field(max_length=200)
    found: bool


@router.post("/errors", status_code=204)
async def failure(
    body: Failure, request: Request, session: SessionDep, redis: RedisDep, visitor: VisitorDep
) -> None:
    await rate_limit.check(redis, "report", rate_limit.client_address(request))
    # The staff's errors count too: a broken page is broken for everyone.
    if not visitor.agent or tracking.BOTS.search(visitor.agent):
        return
    await diagnostics.record_error(
        session, body.message, body.source, section_of(body.path), browser_of(visitor.agent)
    )
    await session.commit()


@router.post("/timings", status_code=204)
async def timings(
    body: Timings, request: Request, session: SessionDep, redis: RedisDep, visitor: VisitorDep
) -> None:
    await rate_limit.check(redis, "report", rate_limit.client_address(request))
    if not tracking.counted(visitor):
        return
    values = {name: getattr(body, name) for name in diagnostics.METRICS}
    await diagnostics.record_timings(
        session,
        section_of(body.path),
        device_of(visitor.agent),
        {name: value for name, value in values.items() if value is not None},
    )
    await session.commit()


@router.post("/searches", status_code=204)
async def search(
    body: Search, request: Request, session: SessionDep, redis: RedisDep, visitor: VisitorDep
) -> None:
    await rate_limit.check(redis, "report", rate_limit.client_address(request))
    if not tracking.counted(visitor):
        return
    await diagnostics.record_search(session, body.scope, body.query, body.found)
    await session.commit()


@router.post("/visits", status_code=204)
async def visit(
    body: Visit,
    request: Request,
    session: SessionDep,
    redis: RedisDep,
    settings: SettingsDep,
    visitor: VisitorDep,
) -> None:
    await rate_limit.check(redis, "visit", rate_limit.client_address(request))
    own = {urlsplit(origin).hostname or "" for origin in settings.allowed_origins}
    own = {host.removeprefix("www.") for host in own}
    await tracking.record_visit(
        session,
        visitor,
        section=section_of(body.path),
        hour=datetime.now(tracking.KYIV).hour,
        source=source_of(body.referrer, body.utm_source, own),
        device=device_of(visitor.agent),
        browser=browser_of(visitor.agent),
    )
    await session.commit()


@router.post("/views", status_code=204)
async def seen(
    body: Seen, request: Request, session: SessionDep, redis: RedisDep, visitor: VisitorDep
) -> None:
    """Works whose cards, with their text, were on the screen long enough to be seen."""
    await rate_limit.check(redis, "seen", rate_limit.client_address(request))
    await publications.record_seen(session, body.works, visitor)


@router.post("/works/{slug}/reading", status_code=204)
async def reading(
    slug: str,
    body: Reading,
    request: Request,
    session: SessionDep,
    redis: RedisDep,
    visitor: VisitorDep,
) -> None:
    await rate_limit.check(redis, "visit", rate_limit.client_address(request))
    work = await publications.public_work(session, slug)
    if work is None:
        raise NotFound("Твір не знайдено.")
    work_id: uuid.UUID = work.id
    reader = visitor.user_id
    before = await tracking.finished_works(session, reader) if reader else 0
    await tracking.record_reading(session, work_id, visitor, body.depth, body.seconds)
    # Most reports finish nothing, and then there is nothing to count again.
    if reader and await tracking.finished_works(session, reader) > before:
        await honours.refresh(session, reader)
    await session.commit()
