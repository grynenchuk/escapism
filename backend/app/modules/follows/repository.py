"""Every query and every new or deleted follow."""

import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import Select, and_, delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute
from sqlalchemy.sql.elements import ColumnElement

from app.modules.follows.models import Follow
from app.modules.publications.models import Work, WorkLike
from app.modules.publications.visibility import public_work_filter
from app.modules.users.models import Profile, User, UserStatus


def _visible() -> tuple[ColumnElement[bool], ...]:
    """Profiles the public may see: public, and their account is active."""
    return (Profile.is_public.is_(True), User.status == UserStatus.ACTIVE)


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class FollowRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def user_id_of(self, slug: str) -> uuid.UUID | None:
        """The owner of a profile whatever its visibility, so that a follow can be removed later."""
        rows = await self.session.scalars(select(Profile.user_id).where(Profile.slug == slug))
        return rows.first()

    async def add_once(self, follower_id: uuid.UUID, author_id: uuid.UUID) -> None:
        statement = (
            insert(Follow)
            .values(follower_id=follower_id, author_id=author_id)
            .on_conflict_do_nothing(index_elements=["follower_id", "author_id"])
        )
        await self.session.execute(statement)

    async def remove(self, follower_id: uuid.UUID, author_id: uuid.UUID) -> None:
        await self.session.execute(
            delete(Follow).where(Follow.follower_id == follower_id, Follow.author_id == author_id)
        )

    async def followed_among(self, follower_id: uuid.UUID, author_ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
        if not author_ids:
            return set()
        rows = await self.session.scalars(
            select(Follow.author_id).where(
                Follow.follower_id == follower_id, Follow.author_id.in_(author_ids)
            )
        )
        return set(rows)

    async def follower_count(self, author_id: uuid.UUID) -> int:
        count = await self.session.scalar(
            select(func.count()).select_from(Follow).where(Follow.author_id == author_id)
        )
        return count or 0

    async def following(self, user_id: uuid.UUID, limit: int, offset: int) -> tuple[list[Profile], int]:
        base = (
            select(Profile)
            .join(Follow, Follow.author_id == Profile.user_id)
            .join(User, User.id == Profile.user_id)
            .where(Follow.follower_id == user_id, *_visible())
        )
        return await self._page(base, Follow.created_at, limit, offset)

    async def followers(self, user_id: uuid.UUID, limit: int, offset: int) -> tuple[list[Profile], int]:
        """The owner sees every active follower, including those whose profiles are still private."""
        base = (
            select(Profile)
            .join(Follow, Follow.follower_id == Profile.user_id)
            .join(User, User.id == Profile.user_id)
            .where(Follow.author_id == user_id, User.status == UserStatus.ACTIVE)
        )
        return await self._page(base, Follow.created_at, limit, offset)

    async def people(
        self,
        viewer_id: uuid.UUID,
        q: str,
        limit: int,
        offset: int,
        only: Sequence[ColumnElement[bool]] = (),
    ) -> list[Profile]:
        """Without a search the newest come first; what was searched for goes by the alphabet."""
        order = (Profile.alias, Profile.user_id) if q.strip() else (User.created_at.desc(), Profile.user_id)
        pattern = f"%{_escape_like(q.strip())}%"
        rows = await self.session.scalars(
            select(Profile)
            .join(User, User.id == Profile.user_id)
            .where(
                Profile.user_id != viewer_id,
                *_visible(),
                *only,
                Profile.alias.ilike(pattern, escape="\\") | Profile.slug.ilike(pattern, escape="\\"),
            )
            .order_by(*order)
            .limit(limit)
            .offset(offset)
        )
        return list(rows)

    async def top_authors(self, limit: int) -> list[tuple[Profile, int, int]]:
        """By the likes of an author's public works, their own left out, then by followers."""
        works = (
            select(Work.author_id, func.count(WorkLike.user_id).label("likes"))
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .outerjoin(WorkLike, and_(WorkLike.work_id == Work.id, WorkLike.user_id != Work.author_id))
            .where(public_work_filter())
            .group_by(Work.author_id)
            .subquery()
        )
        followers = (
            select(func.count())
            .select_from(Follow)
            .where(Follow.author_id == Profile.user_id)
            .correlate(Profile)
            .scalar_subquery()
        )
        rows = await self.session.execute(
            select(Profile, works.c.likes, followers)
            .join(works, works.c.author_id == Profile.user_id)
            .order_by(works.c.likes.desc(), followers.desc(), Profile.alias, Profile.user_id)
            .limit(limit)
        )
        return [(profile, likes, count) for profile, likes, count in rows]

    async def _page(
        self, base: Select[tuple[Profile]], order: InstrumentedAttribute[datetime], limit: int, offset: int
    ) -> tuple[list[Profile], int]:
        total = await self.session.scalar(select(func.count()).select_from(base.subquery()))
        rows = await self.session.scalars(base.order_by(order.desc()).limit(limit).offset(offset))
        return list(rows), total or 0
