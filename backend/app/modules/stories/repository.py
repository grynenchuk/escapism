"""Every query and every new or deleted story for the stories module."""

import uuid

from sqlalchemy import Select, delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased, selectinload

from app.modules.publications.models import Work
from app.modules.publications.visibility import public_work_filter
from app.modules.stories.models import Story, StoryComment, StoryLike
from app.modules.users.models import Profile, User, UserStatus


class StoryRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    def _visible(self) -> Select[tuple[Story]]:
        """Stories still running, by an active account, about a work the public may read."""
        owner = aliased(Profile)
        owner_user = aliased(User)
        public_works = (
            select(Work.id)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(public_work_filter())
        )
        return (
            select(Story)
            .join(owner, owner.user_id == Story.user_id)
            .join(owner_user, owner_user.id == Story.user_id)
            .where(
                Story.expires_at > func.now(),
                owner_user.status == UserStatus.ACTIVE,
                Story.work_id.in_(public_works),
            )
        )

    async def active(self, limit: int = 50) -> list[Story]:
        query = (
            self._visible()
            .options(selectinload(Story.work).selectinload(Work.tags))
            .order_by(Story.created_at.desc(), Story.id)
            .limit(limit)
        )
        rows = await self.session.scalars(query)
        return list(rows.unique())

    async def visible(self, story_id: uuid.UUID) -> Story | None:
        rows = await self.session.scalars(self._visible().where(Story.id == story_id))
        return rows.unique().first()

    async def reactions(
        self, story_ids: list[uuid.UUID], viewer: uuid.UUID
    ) -> tuple[dict[uuid.UUID, int], set[uuid.UUID], dict[uuid.UUID, int]]:
        """Likes per story, the stories the viewer liked, comments per story."""
        likes = await self.session.execute(
            select(StoryLike.story_id, func.count())
            .where(StoryLike.story_id.in_(story_ids))
            .group_by(StoryLike.story_id)
        )
        liked = await self.session.scalars(
            select(StoryLike.story_id).where(StoryLike.story_id.in_(story_ids), StoryLike.user_id == viewer)
        )
        comments = await self.session.execute(
            select(StoryComment.story_id, func.count())
            .join(User, User.id == StoryComment.user_id)
            .where(StoryComment.story_id.in_(story_ids), User.status == UserStatus.ACTIVE)
            .group_by(StoryComment.story_id)
        )
        return (
            {story: count for story, count in likes.all()},
            set(liked.all()),
            {story: count for story, count in comments.all()},
        )

    async def like(self, story_id: uuid.UUID, user_id: uuid.UUID) -> None:
        # Two taps at once must not fail.
        await self.session.execute(
            insert(StoryLike).values(story_id=story_id, user_id=user_id).on_conflict_do_nothing()
        )

    async def unlike(self, story_id: uuid.UUID, user_id: uuid.UUID) -> None:
        await self.session.execute(
            delete(StoryLike).where(StoryLike.story_id == story_id, StoryLike.user_id == user_id)
        )

    async def comments(self, story_id: uuid.UUID, limit: int = 100) -> list[StoryComment]:
        """The newest ones, oldest first."""
        rows = await self.session.scalars(
            select(StoryComment)
            .join(User, User.id == StoryComment.user_id)
            .where(StoryComment.story_id == story_id, User.status == UserStatus.ACTIVE)
            .order_by(StoryComment.created_at.desc(), StoryComment.id)
            .limit(limit)
        )
        return list(reversed(rows.unique().all()))

    async def comment(self, story_id: uuid.UUID, comment_id: uuid.UUID) -> StoryComment | None:
        rows = await self.session.scalars(
            select(StoryComment).where(StoryComment.id == comment_id, StoryComment.story_id == story_id)
        )
        return rows.unique().first()

    def add_comment(self, comment: StoryComment) -> None:
        self.session.add(comment)

    async def remove_comment(self, comment: StoryComment) -> None:
        await self.session.delete(comment)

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
