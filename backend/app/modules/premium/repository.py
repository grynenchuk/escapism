"""Every query about promotions."""

import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.premium.models import Promotion
from app.modules.publications.models import Work
from app.modules.social.models import Post


class PromotionRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def by_request(self, user_id: uuid.UUID, request_id: uuid.UUID) -> Promotion | None:
        query = select(Promotion).where(Promotion.user_id == user_id, Promotion.request_id == request_id)
        return (await self.session.scalars(query)).first()

    async def add(self, row: Promotion) -> None:
        self.session.add(row)
        await self.session.flush()

    async def running_of(self, user_id: uuid.UUID, now: datetime) -> Sequence[Promotion]:
        query = select(Promotion).where(Promotion.user_id == user_id, Promotion.ends_at > now)
        return (await self.session.scalars(query)).all()

    async def used_free_since(self, user_id: uuid.UUID, since: datetime) -> bool:
        query = select(Promotion.id).where(
            Promotion.user_id == user_id, Promotion.price == 0, Promotion.created_at > since
        )
        return await self.session.scalar(query.limit(1)) is not None

    async def newest(self, user_id: uuid.UUID, limit: int) -> Sequence[tuple[Promotion, str]]:
        """With what each one promotes: the work's title, or the post's title or first words."""
        title = func.coalesce(Work.title, Post.title, Post.topic, func.left(Post.body, 80), "")
        query = (
            select(Promotion, title)
            .outerjoin(Post, Post.id == Promotion.post_id)
            .outerjoin(Work, Work.id == Promotion.work_id)
            .where(Promotion.user_id == user_id)
            .order_by(Promotion.created_at.desc())
            .limit(limit)
        )
        return [(row, name) for row, name in (await self.session.execute(query)).all()]

    async def running(self, now: datetime, posts: bool, limit: int) -> Sequence[Promotion]:
        """A random few of those running, so that everyone who paid gets their turn."""
        target = Promotion.post_id if posts else Promotion.work_id
        query = (
            select(Promotion)
            .where(Promotion.ends_at > now, target.is_not(None))
            .order_by(func.random())
            .limit(limit)
        )
        return (await self.session.scalars(query)).all()

    async def count_views(self, ids: Sequence[uuid.UUID]) -> None:
        if ids:
            await self.session.execute(
                update(Promotion).where(Promotion.id.in_(ids)).values(views=Promotion.views + 1)
            )
