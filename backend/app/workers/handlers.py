"""What each kind of job does. Each phase registers its own."""

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.modules.auth import service as auth
from app.modules.auth.models import TokenPurpose
from app.modules.communities.models import CommunityImage
from app.modules.contests import service as contests
from app.modules.events.models import EventImage
from app.modules.jobs.service import Handler
from app.modules.media import service as media
from app.modules.social.models import PostMedia


async def email_link(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await auth.send_link(
        session, get_settings(), uuid.UUID(payload["user"]), TokenPurpose(payload["purpose"])
    )


async def contest_awards(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await contests.issue_awards(session, uuid.UUID(payload["contest"]))


# Every column that points at an uploaded picture. A picture none of them names is removed.
MEDIA_REFERENCES = (CommunityImage.media_id, EventImage.media_id, PostMedia.media_id)


async def media_cleanup(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await media.cleanup(session, MEDIA_REFERENCES)


HANDLERS: dict[str, Handler] = {
    auth.EMAIL_LINK_JOB: email_link,
    contests.AWARDS_JOB: contest_awards,
    media.CLEANUP_JOB: media_cleanup,
}
