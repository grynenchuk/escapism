"""Create and list short lived shares of public works."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFound
from app.modules.publications import service as publications
from app.modules.stories.models import Story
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
