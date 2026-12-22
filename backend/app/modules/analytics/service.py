"""What the administration is told about the platform. Every function asks for `analytics.view`.

Formulas
- active user: signed in or renewed a session on a day (Kyiv).
- view: one reader, one work, one day; see tracking.py. It is not a completed reading.
- engagement of a work or author: (comments + reactions + shares by others) per 100 readers, shown only from
  MIN_READERS readers.
- retention N: of those who registered, the share active on any of the N days after the day of registration.
"""

from datetime import date, datetime, time, timedelta

from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.analytics import diagnostics
from app.modules.analytics import schemas as out
from app.modules.analytics.models import PageVisit
from app.modules.analytics.period import Period, bucket_of
from app.modules.analytics.repository import AnalyticsRepository, measures
from app.modules.analytics.tracking import KYIV, today
from app.modules.jobs import service as jobs
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

MIN_READERS = 5
# An author who has published nothing for this long counts as gone quiet.
QUIET_DAYS = 90
RETENTION_DAYS = (7, 30)


def _period(period: Period) -> out.PeriodOut:
    previous = period.previous
    return out.PeriodOut(
        start=period.start,
        end=period.end,
        previous_start=previous.start,
        previous_end=previous.end,
        bucket=period.bucket,
    )


class _Report:
    """One request's reading: who asks, about which days, and what is recorded since when."""

    def __init__(self, session: AsyncSession, actor: User, period: Period):
        require(permissions_of(actor), Permission.ANALYTICS_VIEW)
        self.repository = AnalyticsRepository(session)
        self.period = period
        self.activity_since: date | None = None
        self.views_since: date | None = None
        self.visits_since: date | None = None

    async def prepare(self) -> "_Report":
        self.activity_since, self.views_since, self.visits_since = await self.repository.tracked_since()
        return self

    async def metric(self, key: out.MetricKey) -> out.Metric:
        measure, period, previous = measures()[key], self.period, self.period.previous
        first_days = {
            "active_users": self.activity_since,
            "views": self.views_since,
            "readers": self.views_since,
            "visits": self.visits_since,
        }
        recorded = key in first_days
        since = first_days.get(key)
        # Before recording began a number is unknown, not zero.
        known = not recorded or (since is not None and period.end >= since)
        comparable = not recorded or (since is not None and previous.start >= since)
        series = await self.repository.series(measure, period) if known else {}
        first = bucket_of(since, period.bucket) if since else None
        return out.Metric(
            key=key,
            value=await self.repository.total(measure, period) if known else None,
            previous=await self.repository.total(measure, previous) if comparable else None,
            series=[
                out.Point(
                    date=step,
                    value=None if recorded and (first is None or step < first) else series.get(step, 0),
                )
                for step in period.steps()
            ],
            tracked_since=since,
            tracked=recorded,
        )

    async def metrics(self, *keys: out.MetricKey) -> list[out.Metric]:
        return [await self.metric(key) for key in keys]

    async def totals(self) -> out.Totals:
        return out.Totals(**await self.repository.totals())

    async def works(
        self,
        sort: str,
        limit: int,
        offset: int = 0,
        category_id: str | None = None,
        format: str | None = None,
    ) -> tuple[list[out.WorkRow], int]:
        rows, total = await self.repository.works(
            self.period, sort, category_id, format, MIN_READERS, limit, offset
        )
        return [out.WorkRow.model_validate(row) for row in rows], total

    async def authors(
        self, sort: str, limit: int, offset: int = 0, q: str = ""
    ) -> tuple[list[out.AuthorRow], int]:
        rows, total = await self.repository.authors(self.period, sort, q, MIN_READERS, limit, offset)
        return [out.AuthorRow.model_validate(row) for row in rows], total

    def known(self, since: date | None) -> bool:
        return since is not None and self.period.end >= since


def _slices(rows: list[tuple[str, int]]) -> list[out.Slice]:
    return [out.Slice(label=label, value=value) for label, value in rows]


async def dashboard(session: AsyncSession, actor: User, period: Period) -> out.Dashboard:
    report = await _Report(session, actor, period).prepare()
    repository = report.repository
    works, _ = await report.works("views", 5)
    authors, _ = await report.authors("views", 5)
    return out.Dashboard(
        period=_period(period),
        metrics=await report.metrics(
            "registrations",
            "active_users",
            "publications",
            "views",
            "readers",
            "comments",
            "reactions",
            "new_authors",
        ),
        totals=await report.totals(),
        formats=_slices(await repository.formats()),
        genres=_slices(await repository.genres()),
        weekdays=await repository.weekdays(period) if report.known(report.activity_since) else None,
        latest_users=[out.Person.model_validate(row) for row in await repository.latest_users(6)],
        latest_works=[out.RecentWork.model_validate(row) for row in await repository.latest_works(6)],
        top_works=works,
        top_authors=authors,
        failed_jobs=await jobs.dead_count(session),
    )


async def audience(session: AsyncSession, actor: User, period: Period) -> out.Audience:
    report = await _Report(session, actor, period).prepare()
    repository, since = report.repository, report.activity_since
    daily = weekly = monthly = returning = None
    retention: list[out.Retention] = []
    if since is not None and report.known(since):
        end = period.end
        daily = await repository.active_between(end, end)
        weekly = await repository.active_between(end - timedelta(days=6), end)
        monthly = await repository.active_between(end - timedelta(days=29), end)
        returning = await repository.returning_users(period)
        for days in RETENTION_DAYS:
            eligible, returned = await repository.retention(period, days, since, today())
            retention.append(out.Retention(days=days, eligible=eligible, returned=returned))
    return out.Audience(
        period=_period(period),
        metrics=await report.metrics("registrations", "active_users", "publications", "views", "comments"),
        totals=await report.totals(),
        daily_active=daily,
        weekly_active=weekly,
        monthly_active=monthly,
        returning_users=returning,
        retention=retention,
    )


async def authors(
    session: AsyncSession, actor: User, period: Period, sort: str, q: str, limit: int, offset: int
) -> out.Authors:
    report = await _Report(session, actor, period).prepare()
    quiet_since = datetime.combine(today() - timedelta(days=QUIET_DAYS), time.min, KYIV)
    items, total = await report.authors(sort, limit, offset, q)
    return out.Authors(
        period=_period(period),
        summary=out.AuthorSummary(**await report.repository.author_summary(period, quiet_since)),
        growth=await report.metric("new_authors"),
        items=items,
        total=total,
        views_tracked_since=report.views_since,
        min_readers=MIN_READERS,
        quiet_days=QUIET_DAYS,
    )


async def works(
    session: AsyncSession,
    actor: User,
    period: Period,
    sort: str,
    category_id: str | None,
    format: str | None,
    limit: int,
    offset: int,
) -> out.Works:
    report = await _Report(session, actor, period).prepare()
    items, total = await report.works(sort, limit, offset, category_id, format)
    return out.Works(
        period=_period(period),
        totals=await report.totals(),
        formats=_slices(await report.repository.formats()),
        genres=_slices(await report.repository.genres()),
        publications=await report.metric("publications"),
        items=items,
        total=total,
        views_tracked_since=report.views_since,
        min_readers=MIN_READERS,
    )


async def readers(session: AsyncSession, actor: User, period: Period) -> out.Readers:
    report = await _Report(session, actor, period).prepare()
    works, _ = await report.works("views", 10)
    return out.Readers(
        period=_period(period),
        metrics=await report.metrics("views", "readers", "comments", "reactions", "follows"),
        summary=out.ReaderSummary(**await report.repository.reader_summary(period)),
        genres=_slices(await report.repository.genres(views_in=period)),
        top_works=[work for work in works if work.views],
        views_tracked_since=report.views_since,
    )


async def traffic(session: AsyncSession, actor: User, period: Period) -> out.Traffic:
    report = await _Report(session, actor, period).prepare()
    repository = report.repository
    sections = await repository.visits_by(PageVisit.section, period)
    return out.Traffic(
        period=_period(period),
        metrics=await report.metrics("visits"),
        **await repository.visit_counts(period),
        sections=_slices(sections),
        sources=_slices(await repository.visits_by(PageVisit.source, period, limit=15)),
        devices=_slices(await repository.visits_by(PageVisit.device, period)),
        browsers=_slices(await repository.visits_by(PageVisit.browser, period)),
        hours=await repository.visit_hours(period),
        funnel=out.Funnel(**await repository.funnel(period)),
        reading=out.ReadThrough(**await repository.read_through(period)),
        visits_tracked_since=report.visits_since,
    )


async def health(session: AsyncSession, redis: Redis, actor: User, period: Period) -> out.Health:
    require(permissions_of(actor), Permission.ANALYTICS_VIEW)
    total, errors = await diagnostics.errors(session, period)
    return out.Health.model_validate(
        {
            "period": _period(period),
            "error_count": total,
            "errors": errors,
            "speed": await diagnostics.speed(session, period, by_section=False),
            "speed_by_section": await diagnostics.speed(session, period, by_section=True),
            "searches": await diagnostics.searches(session, period, missed=False),
            "missed_searches": await diagnostics.searches(session, period, missed=True),
            "api": await diagnostics.requests(redis, period),
            "slow_ms": diagnostics.SLOW_MS,
            "keep_days": diagnostics.KEEP_DAYS,
        }
    )


async def engagement(session: AsyncSession, actor: User, period: Period) -> out.Engagement:
    report = await _Report(session, actor, period).prepare()
    repository = report.repository
    discussed, _ = await report.works("comments", 10)
    active = (
        await repository.active_between(period.start, period.end)
        if report.known(report.activity_since)
        else None
    )
    return out.Engagement(
        period=_period(period),
        metrics=await report.metrics(
            "discussions", "comments", "reactions", "follows", "work_likes", "work_saves"
        ),
        active_users=active,
        participation=out.Participation(**await repository.participation(period)),
        features=[
            out.Feature(key=key, actions=actions, people=people)
            for key, (actions, people) in (await repository.features(period)).items()
        ],
        economy=out.Economy(**await repository.economy(period)),
        discussed_works=[work for work in discussed if work.comments],
        views_tracked_since=report.views_since,
    )


async def contests(session: AsyncSession, actor: User) -> out.Contests:
    require(permissions_of(actor), Permission.ANALYTICS_VIEW)
    found = await AnalyticsRepository(session).contests()
    return out.Contests(
        **{**found, "top": [out.ContestRow.model_validate(row) for row in found["top"]]}
        | {"awards": _slices(found["awards"])}
    )
