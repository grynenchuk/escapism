"""Every query and every new or deleted story for the stories module."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased, selectinload

from app.modules.publications.models import Work
from app.modules.publications.visibility import public_work_filter
from app.modules.stories.models import Story
from app.modules.users.models import Profile, User, UserStatus


class StoryRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def active(self, limit: int = 50) -> list[Story]:
        owner = aliased(Profile)
        owner_user = aliased(User)
        public_works = (
            select(Work.id)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(public_work_filter())
        )
        query = (
            select(Story)
            .join(owner, owner.user_id == Story.user_id)
            .join(owner_user, owner_user.id == Story.user_id)
            .where(
                Story.expires_at > func.now(),
                owner_user.status == UserStatus.ACTIVE,
                Story.work_id.in_(public_works),
            )
            .options(selectinload(Story.work).selectinload(Work.tags))
            .order_by(Story.created_at.desc(), Story.id)
            .limit(limit)
        )
        rows = await self.session.scalars(query)
        return list(rows.unique())

    async def owned(self, story_id: uuid.UUID, user_id: uuid.UUID) -> Story | None:
        rows = await self.session.scalars(select(Story).where(Story.id == story_id, Story.user_id == user_id))
        return rows.first()

    async def with_work(self, story_id: uuid.UUID) -> Story | None:
        query = (
            select(Story)
            .where(Story.id == story_id)
            .options(selectinload(Story.work).selectinload(Work.tags))
        )
        rows = await self.session.scalars(query)
        return rows.first()

    def add(self, story: Story) -> None:
        self.session.add(story)

    async def remove(self, story: Story) -> None:
        await self.session.delete(story)
