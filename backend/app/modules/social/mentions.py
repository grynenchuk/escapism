"""People named with an @ in a chat or on a story."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.text import mentioned_slugs
from app.modules.users.models import Profile, User, UserStatus


async def newly_named(session: AsyncSession, text: str, before: str = "") -> set[uuid.UUID]:
    """Active people named in the text; whoever was already named in the earlier one is left out."""
    names = mentioned_slugs(text) - mentioned_slugs(before)
    if not names:
        return set()
    return set(
        await session.scalars(
            select(Profile.user_id)
            .join(User, User.id == Profile.user_id)
            .where(func.lower(Profile.slug).in_(names), User.status == UserStatus.ACTIVE)
        )
    )
