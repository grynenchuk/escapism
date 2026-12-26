"""The administration's cards and lists that gather several modules. Changes go to the module that owns the
data; here they are only read.
"""

import uuid
from dataclasses import asdict
from datetime import date, timedelta
from pathlib import Path

from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFound
from app.infrastructure.database import Database
from app.modules.admin import schemas as out
from app.modules.admin.repository import AdminRepository
from app.modules.analytics.period import Period
from app.modules.analytics.repository import AnalyticsRepository
from app.modules.analytics.schemas import Point
from app.modules.analytics.tracking import today
from app.modules.audit import service as audit
from app.modules.audit.schemas import AuditEntryOut
from app.modules.awards import service as awards
from app.modules.jobs import service as jobs
from app.modules.publications.models import WorkStatus
from app.modules.system import alerts, errorlog
from app.modules.system import service as system
from app.modules.titles import service as titles
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

HISTORY = 50


async def works(
    session: AsyncSession,
    actor: User,
    *,
    q: str,
    status: str | None,
    category_id: str | None,
    format: str | None,
    author_id: uuid.UUID | None,
    created_from: date | None,
    created_to: date | None,
    sort: str,
    limit: int,
    offset: int,
) -> tuple[list[out.AdminWork], int]:
    require(permissions_of(actor), Permission.WORK_EDIT_ANY)
    found, total = await AdminRepository(session).works(
        q=q,
        status=status,
        category_id=category_id,
        format=format,
        author_id=author_id,
        created_from=created_from,
        created_to=created_to,
        sort=sort,
        limit=limit,
        offset=offset,
    )
    return [out.AdminWork.of(work) for work in found], total


def _without_address(entries: list[AuditEntryOut]) -> list[AuditEntryOut]:
    """For those who may see a work's history but not the journal: names, no addresses."""
    return [entry.model_copy(update={"actor_label": entry.actor_label.split(" <")[0]}) for entry in entries]


async def work(session: AsyncSession, actor: User, work_id: uuid.UUID) -> out.WorkCardAdmin:
    require(permissions_of(actor), Permission.WORK_EDIT_ANY)
    repository = AdminRepository(session)
    found = await repository.work(work_id)
    if found is None:
        raise NotFound("Твір не знайдено.")

    texts: list[out.Text] = []
    # A draft that was never published or taken down is the author's alone.
    if found.status == WorkStatus.PUBLISHED or found.hidden_at is not None:
        await session.refresh(found, ["chapters"])
        texts = [out.Text(title=found.title, body=found.body)] if found.body.strip() else []
        texts += [
            out.Text(title=chapter.title or f"Розділ {chapter.position}", body=chapter.body)
            for chapter in found.chapters
            if chapter.status == "published"
        ]

    analytics = AnalyticsRepository(session)
    period = Period(today() - timedelta(days=29), today())
    _, since, _ = await analytics.tracked_since()
    counted = await analytics.views_of_work(work_id, period) if since else {}
    entries, _ = await audit.history(session, "work", work_id, HISTORY, 0)
    history = [AuditEntryOut.model_validate(entry) for entry in entries]
    if Permission.AUDIT_VIEW not in permissions_of(actor):
        history = _without_address(history)
    return out.WorkCardAdmin(
        work=out.AdminWork.of(found),
        texts=texts,
        views=[
            Point(date=day, value=counted.get(day, 0) if since and day >= since else None)
            for day in period.steps()
        ],
        views_tracked_since=since,
        history=history,
    )


async def user_activity(session: AsyncSession, actor: User, user_id: uuid.UUID) -> out.UserActivity:
    user = await users.get_for(session, actor, user_id)
    repository = AdminRepository(session)
    recent, _ = await repository.works(
        q="", status="published", category_id=None, format=None, author_id=user_id,
        created_from=None, created_to=None, sort="published", limit=10, offset=0,
    )  # fmt: skip
    hidden, _ = await repository.works(
        q="", status="hidden", category_id=None, format=None, author_id=user_id,
        created_from=None, created_to=None, sort="newest", limit=10, offset=0,
    )  # fmt: skip
    history = actions = None
    if Permission.AUDIT_VIEW in permissions_of(actor):
        done_to, _ = await audit.history(session, "user", user_id, HISTORY, 0)
        done_by, _ = await audit.entries(session, actor, audit.Search(actor_id=user_id), 20, 0)
        history = [AuditEntryOut.model_validate(entry) for entry in done_to]
        actions = [AuditEntryOut.model_validate(entry) for entry in done_by]
    numbers = await repository.person_numbers(user_id, today() - timedelta(days=29))
    profile = user.profile
    return out.UserActivity(
        bio=profile.bio,
        is_public=profile.is_public,
        publishing_restricted=profile.publishing_restricted,
        publishing_restriction_reason=profile.publishing_restriction_reason,
        works=out.UserWorks(**await repository.work_counts(user_id)),
        recent_works=[out.AdminWork.of(item) for item in [*hidden, *recent]],
        posts=numbers["posts"],
        reactions_given=numbers["reactions_given"],
        followers=numbers["followers"],
        following=numbers["following"],
        active_days_30=numbers["active_days"],
        contests=[
            out.ContestPart(slug=slug, title=title, entries=entries)
            for slug, title, entries in await repository.contests_of(user_id)
        ],
        awards=await awards.of_user(session, user_id),
        titles=await titles.held(session, user_id),
        history=history,
        actions=actions,
    )


async def system_state(
    session: AsyncSession, actor: User, database: Database, redis: Redis, media_dir: Path
) -> out.System:
    require(permissions_of(actor), Permission.JOBS_MANAGE)
    health = await system.health(database, redis)
    failed, total = await jobs.dead(session, 50)
    found = await alerts.checks(session, redis, media_dir)
    try:
        errors = await errorlog.latest(redis)
    except Exception:
        errors = []  # Redis is down, which the checks already say.
    return out.System(
        checks=[out.CheckRow(**asdict(check)) for check in found],
        errors=[out.ServerError.model_validate(row) for row in errors],
        database=health.database,
        redis=health.redis,
        pending_jobs=await jobs.pending_count(session),
        failed=[
            out.JobRow(
                id=job.id,
                kind=job.kind,
                attempts=job.attempts,
                last_error=job.last_error,
                created_at=job.created_at,
                finished_at=job.finished_at,
            )
            for job in failed
        ],
        failed_total=total,
    )
