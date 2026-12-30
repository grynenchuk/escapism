"""A work read aloud by its author: one recording to a work, uploaded beforehand like that of a post."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFound
from app.modules.media import service as media
from app.modules.media.schemas import VoiceIn
from app.modules.publications.models import Work, WorkStatus
from app.modules.publications.publishing import require_may_publish
from app.modules.publications.repository import PublicationRepository
from app.modules.publications.visibility import public_work_filter
from app.modules.users.models import Profile, User
from app.modules.users.permissions import Permission, permissions_of, require, standing_of


async def set_voice(session: AsyncSession, user: User, work_id: uuid.UUID, voice: VoiceIn | None) -> Work:
    """Puts a recording to a work, or takes it away. The clean-up removes the one it had."""
    require(permissions_of(user), Permission.WORK_CREATE)
    work = await PublicationRepository(session).draft_for(work_id, user.id)
    if work is None:
        raise NotFound("Твір не знайдено.")
    if voice is not None:
        if work.status == WorkStatus.PUBLISHED:
            # Readers hear it at once, so it asks what publishing asks.
            require_may_publish(standing_of(user.profile))
        await media.require_own(session, user, [voice.media_id], kind="audio/")
    work.voice_id = voice.media_id if voice else None
    work.voice = (
        {"seconds": voice.seconds, "wave": voice.wave, "caption": voice.caption.strip()} if voice else {}
    )
    await session.commit()
    await session.refresh(work)
    return work


async def is_public(session: AsyncSession, media_id: uuid.UUID) -> bool:
    """Whether the recording is the voice of a work the public may read."""
    query = (
        select(Work.id)
        .join(Profile, Profile.user_id == Work.author_id)
        .join(User, User.id == Work.author_id)
        .where(Work.voice_id == media_id, public_work_filter())
        .limit(1)
    )
    return await session.scalar(query) is not None
