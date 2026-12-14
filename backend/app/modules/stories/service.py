"""Create and list short lived shares of public works."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import NotFound
from app.modules.publications.models import Work
from app.modules.publications.repository import PublicationRepository
from app.modules.stories.models import Story
from app.modules.stories.repository import StoryRepository
from app.modules.users.models import User


async def active(session: AsyncSession, limit: int = 50) -> list[Story]:
    return await StoryRepository(session).active(limit)


async def create(session: AsyncSession, user: User, work_slug: str, caption: str) -> Story:
    work = await PublicationRepository(session).by_slug(work_slug)
    if work is None:
        raise NotFound("Опублікований твір не знайдено.")

    now = datetime.now(UTC)
    story = Story(
        user_id=user.id,
        work_id=work.id,
        caption=caption.strip(),
        created_at=now,
        expires_at=now + timedelta(hours=24),
    )
    session.add(story)
    await session.commit()
    result = await session.scalar(
        select(Story).where(Story.id == story.id).options(selectinload(Story.work).selectinload(Work.tags))
    )
    return result or story


async def delete(session: AsyncSession, user: User, story_id: uuid.UUID) -> None:
    story = await StoryRepository(session).owned(story_id, user.id)
    if story is None:
        raise NotFound("Історію не знайдено.")
    await session.delete(story)
    await session.commit()
