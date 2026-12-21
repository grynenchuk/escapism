"""What the honours ask of contests. Apart from the service, which calls into the honours."""

import uuid
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.contests.models import Contest
from app.modules.contests.repository import ContestRepository


async def contest_named(session: AsyncSession, slug: str) -> Contest | None:
    """For an award that refers to a contest."""
    return await ContestRepository(session).by_slug(slug)


async def count(session: AsyncSession, user_id: uuid.UUID) -> int:
    """Participation is confirmed once submissions have closed with the entry still in."""
    return await ContestRepository(session).participation_count(user_id, datetime.now(UTC))
