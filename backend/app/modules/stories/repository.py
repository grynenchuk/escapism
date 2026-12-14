"""Queries for active community stories."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased, selectinload

from app.modules.publications.models import Work, WorkStatus
from app.modules.publications.repository import public_work_filter
from app.modules.stories.models import Story
from app.modules.users.models import Profile, User, UserStatus


class StoryRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def active(self, limit: int = 50) -> list[Story]:
        owner = aliased(Profile)
        owner_user = aliased(User)
        query = (
            select(Story)
            .join(owner, owner.user_id == Story.user_id)
            .join(owner_user, owner_user.id == Story.user_id)
            .where(
                Story.expires_at > func.now(),
                owner_user.status == UserStatus.ACTIVE,
                Work.id.in_(
                    select(Work.id)
                    .join(Profile, Profile.user_id == Work.author_id)
                    .join(User, User.id == Work.author_id)
                    .where(public_work_filter(), Work.status == WorkStatus.PUBLISHED)
                ),
            )
            .options(selectinload(Story.work).selectinload(Work.tags))
            .order_by(Story.created_at.desc(), Story.id)
            .limit(limit)
        )
        rows = await self.session.scalars(query)
        return list(rows.unique())

    async def owned(self, story_id: uuid.UUID, user_id: uuid.UUID) -> Story | None:
        return await self.session.scalar(
            select(Story).where(Story.id == story_id, Story.user_id == user_id)
        )
