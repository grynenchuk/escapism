"""Follow and unfollow authors, and the lists of who follows whom."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Invalid, NotFound
from app.modules.follows.repository import FollowRepository
from app.modules.publications import service as publications
from app.modules.users.models import Profile, User


async def follow(session: AsyncSession, user: User, slug: str) -> None:
    author = await publications.author(session, slug)
    if author.user_id == user.id:
        raise Invalid("Не можна стежити за самим собою.", "self_follow")
    await FollowRepository(session).add_once(user.id, author.user_id)
    await session.commit()


async def unfollow(session: AsyncSession, user: User, slug: str) -> None:
    repository = FollowRepository(session)
    author_id = await repository.user_id_of(slug)
    if author_id is None:
        raise NotFound("Автора не знайдено.")
    await repository.remove(user.id, author_id)
    await session.commit()


async def following(session: AsyncSession, user: User, limit: int, offset: int) -> tuple[list[Profile], int]:
    return await FollowRepository(session).following(user.id, limit, offset)


async def followers(session: AsyncSession, user: User, limit: int, offset: int) -> tuple[list[Profile], int]:
    return await FollowRepository(session).followers(user.id, limit, offset)


async def people(session: AsyncSession, viewer: User, q: str) -> list[tuple[Profile, bool]]:
    """Public people matching the text, each with whether the viewer already follows them."""
    repository = FollowRepository(session)
    found = await repository.people(viewer.id, q, limit=30)
    followed = await repository.followed_among(viewer.id, [profile.user_id for profile in found])
    return [(profile, profile.user_id in followed) for profile in found]


async def stats(session: AsyncSession, author_id: uuid.UUID, viewer: User | None) -> tuple[int, bool]:
    """How many follow the author, and whether the viewer is one of them."""
    repository = FollowRepository(session)
    count = await repository.follower_count(author_id)
    followed = viewer is not None and author_id in await repository.followed_among(viewer.id, [author_id])
    return count, followed
