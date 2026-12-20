"""Create and list short lived shares of public works."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Forbidden, NotFound
from app.modules.publications import service as publications
from app.modules.stories.models import Story, StoryComment
from app.modules.stories.repository import StoryRepository
from app.modules.users.models import User


async def active(session: AsyncSession, limit: int = 50) -> list[Story]:
    return await StoryRepository(session).active(limit)


async def create(session: AsyncSession, user: User, work_slug: str, caption: str) -> Story:
    work = await publications.public_work(session, work_slug)
    if work is None:
        raise NotFound("Опублікований твір не знайдено.")

    repository = StoryRepository(session)
    now = datetime.now(UTC)
    story = Story(
        user_id=user.id,
        work_id=work.id,
        caption=caption.strip(),
        created_at=now,
        expires_at=now + timedelta(hours=24),
    )
    repository.add(story)
    await session.commit()
    return await repository.with_work(story.id) or story


async def delete(session: AsyncSession, user: User, story_id: uuid.UUID) -> None:
    repository = StoryRepository(session)
    story = await repository.owned(story_id, user.id)
    if story is None:
        raise NotFound("Історію не знайдено.")
    await repository.remove(story)
    await session.commit()


async def reactions(
    session: AsyncSession, viewer: User, stories: list[Story]
) -> tuple[dict[uuid.UUID, int], set[uuid.UUID], dict[uuid.UUID, int]]:
    return await StoryRepository(session).reactions([story.id for story in stories], viewer.id)


async def _visible(repository: StoryRepository, story_id: uuid.UUID) -> Story:
    story = await repository.visible(story_id)
    if story is None:
        raise NotFound("Історія вже зникла.")
    return story


async def like(session: AsyncSession, user: User, story_id: uuid.UUID, liked: bool) -> None:
    repository = StoryRepository(session)
    await _visible(repository, story_id)
    if liked:
        await repository.like(story_id, user.id)
    else:
        await repository.unlike(story_id, user.id)
    await session.commit()


async def comments(session: AsyncSession, user: User, story_id: uuid.UUID) -> list[tuple[StoryComment, bool]]:
    """Each comment with whether this person may delete it."""
    repository = StoryRepository(session)
    story = await _visible(repository, story_id)
    return [(item, user.id in (item.user_id, story.user_id)) for item in await repository.comments(story_id)]


async def comment(session: AsyncSession, user: User, story_id: uuid.UUID, body: str) -> StoryComment:
    # Comments are signed, so writing one needs a public profile.
    if not user.profile.is_public:
        raise Forbidden("Щоб коментувати, відкрий свій профіль для читачів.", "profile_required")
    repository = StoryRepository(session)
    await _visible(repository, story_id)
    item = StoryComment(story_id=story_id, user_id=user.id, body=body)
    repository.add_comment(item)
    await session.commit()
    await session.refresh(item, ["created_at", "author"])
    return item


async def delete_comment(
    session: AsyncSession, user: User, story_id: uuid.UUID, comment_id: uuid.UUID
) -> None:
    """The writer removes their own words; the story's owner tidies their story."""
    repository = StoryRepository(session)
    story = await _visible(repository, story_id)
    item = await repository.comment(story_id, comment_id)
    if item is None or user.id not in (item.user_id, story.user_id):
        raise NotFound("Коментар не знайдено.")
    await repository.remove_comment(item)
    await session.commit()
