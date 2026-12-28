"""Follow and unfollow authors, and the lists of who follows whom."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Invalid, NotFound
from app.modules.achievements.signals import touched
from app.modules.follows.repository import FollowRepository
from app.modules.publications import service as publications
from app.modules.users import service as users
from app.modules.users.models import Profile, User


async def follow(session: AsyncSession, user: User, slug: str) -> None:
    author = await publications.author(session, slug)
    if author.user_id == user.id:
        raise Invalid("Не можна дружити із самим собою.", "self_follow")
    repository = FollowRepository(session)
    new = author.user_id not in await repository.followed_among(user.id, [author.user_id])
    await repository.add_once(user.id, author.user_id)
    if new:
        # Imported here: the social module imports follows for the feed.
        from app.modules.social.service import notify_follow

        await notify_follow(session, author.user_id, user.id)
        # Imported here: the honours count followers, so they import this module.
        from app.modules.achievements import service as honours

        await honours.refresh(session, author.user_id)
        await touched(session, user.id)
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


async def people(
    session: AsyncSession, viewer: User, q: str, limit: int, offset: int, online: bool = False
) -> list[tuple[Profile, bool, bool]]:
    """Public people matching the text, or all of them from the newest, each with whether the viewer
    already follows them and whether they are online. `online` leaves only the last."""
    repository = FollowRepository(session)
    only = users.online_filter() if online else ()
    found = await repository.people(viewer.id, q, limit, offset, only)
    ids = [profile.user_id for profile in found]
    followed = await repository.followed_among(viewer.id, ids)
    here = await users.online_among(session, ids)
    return [(profile, profile.user_id in followed, profile.user_id in here) for profile in found]


async def top_authors(
    session: AsyncSession, viewer: User | None, limit: int
) -> list[tuple[Profile, bool, int, int]]:
    """The ranking of authors: the profile, whether the viewer follows them, their likes and followers."""
    repository = FollowRepository(session)
    found = await repository.top_authors(limit)
    ids = [profile.user_id for profile, _, _ in found]
    followed = await repository.followed_among(viewer.id, ids) if viewer else set()
    return [(profile, profile.user_id in followed, likes, followers) for profile, likes, followers in found]


async def stats(session: AsyncSession, author_id: uuid.UUID, viewer: User | None) -> tuple[int, bool]:
    """How many follow the author, and whether the viewer is one of them."""
    repository = FollowRepository(session)
    count = await repository.follower_count(author_id)
    followed = viewer is not None and author_id in await repository.followed_among(viewer.id, [author_id])
    return count, followed


async def followed(session: AsyncSession, follower_id: uuid.UUID, authors: list[uuid.UUID]) -> set[uuid.UUID]:
    """Which of these authors the person follows."""
    return await FollowRepository(session).followed_among(follower_id, authors)
