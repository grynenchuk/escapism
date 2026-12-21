"""Reading for the administration's lists and cards. Writes belong to the modules that own the tables."""

import uuid
from collections.abc import Sequence
from datetime import date, datetime, time, timedelta
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.engine import Row
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import undefer
from sqlalchemy.sql.elements import ColumnElement

from app.modules.analytics.models import ActivityDay
from app.modules.analytics.tracking import KYIV
from app.modules.contests.models import Contest, ContestEntry
from app.modules.follows.models import Follow
from app.modules.publications.models import Work, WorkStatus
from app.modules.social.models import Post, PostLike, PostStatus
from app.modules.users.models import Profile


class AdminRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def works(
        self,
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
    ) -> tuple[Sequence[Work], int]:
        query = select(Work)
        if q:
            query = query.where(
                or_(
                    Work.title.icontains(q, autoescape=True),
                    Work.author.has(Profile.alias.icontains(q, autoescape=True)),
                )
            )
        if status == "hidden":
            query = query.where(Work.hidden_at.is_not(None))
        elif status:
            query = query.where(Work.status == status, Work.hidden_at.is_(None))
        if category_id:
            query = query.where(Work.category_id == category_id)
        if format:
            query = query.where(Work.format == format)
        if author_id:
            query = query.where(Work.author_id == author_id)
        if created_from:
            query = query.where(Work.created_at >= datetime.combine(created_from, time.min, KYIV))
        if created_to:
            after = datetime.combine(created_to + timedelta(days=1), time.min, KYIV)
            query = query.where(Work.created_at < after)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery())) or 0
        orders: dict[str, ColumnElement[Any]] = {
            "newest": Work.created_at.desc(),
            "oldest": Work.created_at.asc(),
            "published": Work.published_at.desc().nulls_last(),
            "views": Work.view_count.desc(),
            "title": Work.title.asc(),
        }
        found = await self.session.scalars(query.order_by(orders[sort], Work.id).limit(limit).offset(offset))
        return found.unique().all(), total

    async def work(self, work_id: uuid.UUID) -> Work | None:
        query = select(Work).where(Work.id == work_id).options(undefer(Work.body))
        found: Work | None = (await self.session.scalars(query)).unique().one_or_none()
        return found

    async def work_counts(self, author_id: uuid.UUID) -> dict[str, int]:
        row = (
            await self.session.execute(
                select(
                    func.count().filter(Work.status == WorkStatus.PUBLISHED, Work.hidden_at.is_(None)),
                    func.count().filter(Work.status == WorkStatus.DRAFT, Work.hidden_at.is_(None)),
                    func.count().filter(Work.hidden_at.is_not(None)),
                ).where(Work.author_id == author_id)
            )
        ).one()
        return {"published": int(row[0]), "drafts": int(row[1]), "hidden": int(row[2])}

    async def person_numbers(self, user_id: uuid.UUID, since: date) -> dict[str, int]:
        queries = {
            "posts": select(func.count())
            .select_from(Post)
            .where(Post.user_id == user_id, Post.status != PostStatus.DRAFT),
            "reactions_given": select(func.count()).select_from(PostLike).where(PostLike.user_id == user_id),
            "followers": select(func.count()).select_from(Follow).where(Follow.author_id == user_id),
            "following": select(func.count()).select_from(Follow).where(Follow.follower_id == user_id),
            "active_days": select(func.count())
            .select_from(ActivityDay)
            .where(ActivityDay.user_id == user_id, ActivityDay.day >= since),
        }
        return {name: int(await self.session.scalar(query) or 0) for name, query in queries.items()}

    async def contests_of(self, user_id: uuid.UUID) -> Sequence[Row[Any]]:
        """Which contests and how many entries. Not which poems: entries stay sealed until voting ends."""
        rows = await self.session.execute(
            select(Contest.slug, Contest.title, func.count().label("entries"))
            .join(ContestEntry, ContestEntry.contest_id == Contest.id)
            .where(ContestEntry.author_id == user_id)
            .group_by(Contest.id)
            .order_by(func.max(ContestEntry.created_at).desc())
            .limit(30)
        )
        return rows.all()
