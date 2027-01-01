"""Every query and every new or deleted story for the stories module."""

import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import Select, and_, case, delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.communities.visibility import member_community_ids, public_community_ids
from app.modules.publications.models import Work
from app.modules.publications.visibility import public_work_filter
from app.modules.social.models import Post
from app.modules.social.visibility import visible_posts
from app.modules.stories.models import Story, StoryComment, StoryLike, StoryView
from app.modules.users.models import Profile, User, UserStatus


class StoryRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    def _visible(self, viewer: uuid.UUID) -> Select[tuple[Story]]:
        """Stories still running, by an active account. A shared work or post must be public;
        a community's story is for those who may read the community."""
        public_works = (
            select(Work.id)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(public_work_filter())
        )
        return select(Story).where(
            Story.expires_at > func.now(),
            Story.user_id.in_(select(User.id).where(User.status == UserStatus.ACTIVE)),
            or_(Story.work_id.is_(None), Story.work_id.in_(public_works)),
            or_(
                Story.post_id.is_(None),
                Story.post_id.in_(visible_posts(None).with_only_columns(Post.id)),
            ),
            or_(
                Story.community_id.is_(None),
                Story.community_id.in_(public_community_ids()),
                Story.community_id.in_(member_community_ids(viewer)),
            ),
        )

    async def open_posts(self, ids: set[uuid.UUID]) -> list[Post]:
        """Of these posts, those anyone may read: a story shows its card to everybody."""
        return list((await self.session.scalars(visible_posts(None).where(Post.id.in_(ids)))).unique())

    async def active(
        self,
        viewer: uuid.UUID,
        limit: int,
        community_id: uuid.UUID | None = None,
        author: str | None = None,
    ) -> list[Story]:
        query = self._visible(viewer)
        if community_id is not None:
            query = query.where(Story.community_id == community_id)
        if author is not None:
            # An author's page shows their own stories, not those they made for communities.
            query = query.where(
                Story.community_id.is_(None),
                Story.user_id.in_(select(Profile.user_id).where(Profile.slug == author)),
            )
        rows = await self.session.scalars(
            query.options(selectinload(Story.work).selectinload(Work.tags))
            .order_by(Story.created_at.desc(), Story.id)
            .limit(limit)
        )
        return list(rows.unique())

    async def visible(self, viewer: uuid.UUID, story_id: uuid.UUID) -> Story | None:
        rows = await self.session.scalars(self._visible(viewer).where(Story.id == story_id))
        return rows.unique().first()

    async def shows(self, viewer: uuid.UUID, media_id: uuid.UUID) -> bool:
        query = self._visible(viewer).where(Story.media_id == media_id).with_only_columns(Story.id)
        return await self.session.scalar(query) is not None

    async def uses(self, media_id: uuid.UUID) -> bool:
        return await self.session.scalar(select(Story.id).where(Story.media_id == media_id)) is not None

    async def seen(self, story_ids: list[uuid.UUID], viewer: uuid.UUID) -> set[uuid.UUID]:
        rows = await self.session.scalars(
            select(StoryView.story_id).where(StoryView.story_id.in_(story_ids), StoryView.user_id == viewer)
        )
        return set(rows)

    async def view(self, story_id: uuid.UUID, user_id: uuid.UUID) -> None:
        await self.session.execute(
            insert(StoryView).values(story_id=story_id, user_id=user_id).on_conflict_do_nothing()
        )

    async def view_counts(self, stories: Sequence[Story]) -> dict[uuid.UUID, int]:
        """How many active accounts, the maker aside, saw each story."""
        rows = await self.session.execute(
            select(StoryView.story_id, func.count())
            .join(Story, Story.id == StoryView.story_id)
            .join(User, User.id == StoryView.user_id)
            .where(
                StoryView.story_id.in_([story.id for story in stories]),
                StoryView.user_id != Story.user_id,
                User.status == UserStatus.ACTIVE,
            )
            .group_by(StoryView.story_id)
        )
        return {story: count for story, count in rows.all()}

    async def viewers(self, story: Story, limit: int = 200) -> list[tuple[Profile, datetime | None, bool]]:
        """Viewers with an open profile, the latest first. The time is left out for those who keep
        their presence to themselves (Premium's `hide_online`)."""
        hides = and_(Profile.hide_online.is_(True), Profile.premium_until > func.now())
        seen_at = case((hides, None), else_=StoryView.viewed_at)
        liked = (
            select(StoryLike.user_id)
            .where(StoryLike.story_id == story.id, StoryLike.user_id == Profile.user_id)
            .exists()
        )
        rows = await self.session.execute(
            select(Profile, seen_at, liked)
            .join(StoryView, StoryView.user_id == Profile.user_id)
            .join(User, User.id == Profile.user_id)
            .where(
                StoryView.story_id == story.id,
                StoryView.user_id != story.user_id,
                User.status == UserStatus.ACTIVE,
                Profile.is_public.is_(True),
            )
            .order_by(liked.desc(), seen_at.desc().nulls_last(), Profile.alias, Profile.user_id)
            .limit(limit)
        )
        return [(profile, at, likes) for profile, at, likes in rows.tuples()]

    async def closed_viewers(self, story: Story) -> int:
        """Viewers whose profile is closed: counted, never named."""
        count = await self.session.scalar(
            select(func.count())
            .select_from(StoryView)
            .join(Profile, Profile.user_id == StoryView.user_id)
            .join(User, User.id == StoryView.user_id)
            .where(
                StoryView.story_id == story.id,
                StoryView.user_id != story.user_id,
                User.status == UserStatus.ACTIVE,
                Profile.is_public.is_(False),
            )
        )
        return count or 0

    async def expired_with_media(self, before: datetime, limit: int) -> list[Story]:
        rows = await self.session.scalars(
            select(Story).where(Story.expires_at < before, Story.media_id.is_not(None)).limit(limit)
        )
        return list(rows.unique())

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

    async def like(self, story_id: uuid.UUID, user_id: uuid.UUID) -> bool:
        """Whether the like is new. Two taps at once must not fail."""
        added = await self.session.scalar(
            insert(StoryLike)
            .values(story_id=story_id, user_id=user_id)
            .on_conflict_do_nothing()
            .returning(StoryLike.user_id)
        )
        return added is not None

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

    async def talkers(self, story_id: uuid.UUID, slugs: set[str]) -> set[uuid.UUID]:
        """Of the people with these addresses, those who have written under the story."""
        rows = await self.session.scalars(
            select(Profile.user_id)
            .join(StoryComment, StoryComment.user_id == Profile.user_id)
            .where(StoryComment.story_id == story_id, func.lower(Profile.slug).in_(slugs))
        )
        return set(rows)

    def add_comment(self, comment: StoryComment) -> None:
        self.session.add(comment)

    async def remove_comment(self, comment: StoryComment) -> None:
        await self.session.delete(comment)

    async def by_id(self, story_id: uuid.UUID) -> Story | None:
        rows = await self.session.scalars(
            select(Story)
            .where(Story.id == story_id)
            .options(selectinload(Story.work).selectinload(Work.tags))
            .execution_options(populate_existing=True)
        )
        return rows.unique().first()

    def add(self, story: Story) -> None:
        self.session.add(story)

    async def remove(self, story: Story) -> None:
        await self.session.delete(story)
        await self.session.flush()
