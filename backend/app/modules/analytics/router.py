from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.dependencies import RedisDep, SessionDep, UserDep
from app.modules.analytics import mine, schemas, service
from app.modules.analytics.period import Period, period
from app.modules.publications.models import WorkFormat

router = APIRouter(prefix="/admin", tags=["analytics"])


def _period(
    start: Annotated[date | None, Query()] = None, end: Annotated[date | None, Query()] = None
) -> Period:
    return period(start, end)


PeriodDep = Annotated[Period, Depends(_period)]
# Outside the administration: whoever is signed in asks about their own works.
own = APIRouter(prefix="/me", tags=["analytics"])


@own.get("/statistics")
async def my_statistics(user: UserDep, session: SessionDep, days: PeriodDep) -> mine.MyStatistics:
    return await mine.statistics(session, user, days)


Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get("/dashboard")
async def dashboard(actor: UserDep, session: SessionDep, days: PeriodDep) -> schemas.Dashboard:
    return await service.dashboard(session, actor, days)


@router.get("/analytics/audience")
async def audience(actor: UserDep, session: SessionDep, days: PeriodDep) -> schemas.Audience:
    return await service.audience(session, actor, days)


@router.get("/analytics/authors")
async def authors(
    actor: UserDep,
    session: SessionDep,
    days: PeriodDep,
    sort: schemas.AuthorSort = "views",
    q: Annotated[str, Query(max_length=100)] = "",
    limit: Limit = 25,
    offset: Offset = 0,
) -> schemas.Authors:
    return await service.authors(session, actor, days, sort, q.strip(), limit, offset)


@router.get("/analytics/works")
async def works(
    actor: UserDep,
    session: SessionDep,
    days: PeriodDep,
    sort: schemas.WorkSort = "views",
    category_id: Annotated[str | None, Query(max_length=90)] = None,
    format: WorkFormat | None = None,
    limit: Limit = 25,
    offset: Offset = 0,
) -> schemas.Works:
    return await service.works(session, actor, days, sort, category_id, format, limit, offset)


@router.get("/analytics/readers")
async def readers(actor: UserDep, session: SessionDep, days: PeriodDep) -> schemas.Readers:
    return await service.readers(session, actor, days)


@router.get("/analytics/traffic")
async def traffic(actor: UserDep, session: SessionDep, days: PeriodDep) -> schemas.Traffic:
    return await service.traffic(session, actor, days)


@router.get("/analytics/health")
async def health(actor: UserDep, session: SessionDep, redis: RedisDep, days: PeriodDep) -> schemas.Health:
    return await service.health(session, redis, actor, days)


@router.get("/analytics/engagement")
async def engagement(actor: UserDep, session: SessionDep, days: PeriodDep) -> schemas.Engagement:
    return await service.engagement(session, actor, days)


@router.get("/analytics/contests")
async def contests(actor: UserDep, session: SessionDep) -> schemas.Contests:
    return await service.contests(session, actor)
