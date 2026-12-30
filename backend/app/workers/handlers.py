"""What each kind of job does. Each phase registers its own."""

import uuid
from datetime import date
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.modules.achievements import service as honours
from app.modules.achievements import signals
from app.modules.auction import service as auction
from app.modules.auth import service as auth
from app.modules.auth.models import TokenPurpose
from app.modules.communities.models import CommunityImage
from app.modules.contests import audience
from app.modules.contests import service as contests
from app.modules.duels import calls as duel_calls
from app.modules.duels import service as duels
from app.modules.events.models import EventImage
from app.modules.jobs.service import Handler
from app.modules.mailing import service as mailing
from app.modules.media import service as media
from app.modules.monthly import service as monthly
from app.modules.publications.models import Work
from app.modules.referrals import service as referrals
from app.modules.social.models import Message, PostMedia
from app.modules.stories import service as stories
from app.modules.stories.models import Story
from app.modules.users.models import Profile


async def email_link(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await auth.send_link(
        session, get_settings(), uuid.UUID(payload["user"]), TokenPurpose(payload["purpose"])
    )


async def honours_recount(session: AsyncSession, payload: dict[str, Any]) -> str:
    await honours.rebuild(session, uuid.UUID(payload["user"]))
    return "recounted"


async def honours_refresh(session: AsyncSession, payload: dict[str, Any]) -> str:
    """Everything that waits for a person to have done enough: honours, the month's tasks, invitations."""
    user_id = uuid.UUID(payload["user"])
    await honours.refresh(session, user_id)
    await monthly.settle(session, user_id)
    await referrals.settle(session, user_id)
    return "refreshed"


async def mail_send(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await mailing.send_job(session, get_settings(), payload)


async def contest_results(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await contests.close_voting(session, uuid.UUID(payload["contest"]))


async def contest_announce(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await contests.announce_job(session, uuid.UUID(payload["contest"]))


async def contest_closing(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await contests.closing_job(session, uuid.UUID(payload["contest"]))


async def contest_judging(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await contests.judging_job(session, uuid.UUID(payload["contest"]))


async def duel_results(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await duels.close(session, uuid.UUID(payload["duel"]))


async def duel_call_expired(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await duel_calls.expire(session, uuid.UUID(payload["call"]))


async def auction_settle(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await auction.settle(session, date.fromisoformat(payload["week"]))


# Every column that points at an uploaded picture. A picture none of them names is removed.
MEDIA_REFERENCES = (
    CommunityImage.media_id,
    EventImage.media_id,
    PostMedia.media_id,
    Story.media_id,
    Profile.photo_id,
    Message.attachment_id,
    Work.voice_id,
)


async def media_cleanup(session: AsyncSession, payload: dict[str, Any]) -> str:
    await stories.purge_expired(session)
    return await media.cleanup(session, MEDIA_REFERENCES)


HANDLERS: dict[str, Handler] = {
    auction.SETTLE_JOB: auction_settle,
    auth.EMAIL_LINK_JOB: email_link,
    contests.AWARDS_JOB: contest_results,
    audience.ANNOUNCE_JOB: contest_announce,
    audience.CLOSING_JOB: contest_closing,
    audience.JUDGING_JOB: contest_judging,
    duels.CLOSE_JOB: duel_results,
    duel_calls.EXPIRE_JOB: duel_call_expired,
    honours.RECOUNT_JOB: honours_recount,
    signals.REFRESH_JOB: honours_refresh,
    mailing.SEND_JOB: mail_send,
    media.CLEANUP_JOB: media_cleanup,
}
