"""Inviting friends. Both are paid when the newcomer has settled in, not when the account appears: an empty
account must be worth nothing, or people would make them for Sparks.
"""

import secrets
import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import NotFound
from app.modules.achievements.models import AuthorWork, LedgerState
from app.modules.achievements.signals import touched
from app.modules.analytics.models import ActivityDay
from app.modules.referrals.models import InviteCode, Referral
from app.modules.referrals.schemas import InvitationsOut, InviterOut
from app.modules.social.models import NotificationKind, Post
from app.modules.social.notify import notify
from app.modules.social.visibility import is_published
from app.modules.users import service as users
from app.modules.users.models import Profile, User, UserStatus
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind
from app.modules.wallet.repository import WalletRepository
from app.modules.wallet.rewards import COMMENT_MIN_LENGTH, ZONE

INVITER_BONUS, FRIEND_BONUS = 100, 50
# To settle in: a confirmed address, visits on this many days, and one work or this many real comments.
VISITS, COMMENTS, MIN_WORDS = 3, 2, 5
# Friends paid for within a calendar month; the others wait for the next one.
MONTH_LIMIT = 10
REASON, WELCOME = "referral", "referral_welcome"


async def _code(session: AsyncSession, user_id: uuid.UUID) -> str:
    query = select(InviteCode.code).where(InviteCode.user_id == user_id)
    while not (found := await session.scalar(query)):
        # Without a target, a clash of either key does nothing and the loop looks again.
        values = {"user_id": user_id, "code": secrets.token_urlsafe(6)}
        await session.execute(insert(InviteCode).values(values).on_conflict_do_nothing())
    return found


def _month_start() -> datetime:
    now = datetime.now(ZONE)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0).astimezone(UTC)


async def mine(session: AsyncSession, settings: Settings, user: User) -> InvitationsOut:
    code = await _code(session, user.id)
    joined, settled = (
        await session.execute(
            select(func.count(), func.count(Referral.settled_at)).where(Referral.inviter_id == user.id)
        )
    ).one()
    paid = await WalletRepository(session).count_since(user.id, REASON, _month_start())
    await session.commit()
    return InvitationsOut(
        code=code,
        link=f"{settings.site_url.rstrip('/')}/register?invite={code}",
        joined=joined,
        settled=settled,
        bonus_inviter=INVITER_BONUS,
        bonus_friend=FRIEND_BONUS,
        visits_needed=VISITS,
        month_limit=MONTH_LIMIT,
        paid_this_month=paid,
    )


async def _inviter(session: AsyncSession, code: str) -> tuple[uuid.UUID, str] | None:
    row = (
        await session.execute(
            select(User.id, Profile.alias)
            .join(InviteCode, InviteCode.user_id == User.id)
            .join(Profile, Profile.user_id == User.id)
            .where(InviteCode.code == code, User.status == UserStatus.ACTIVE)
        )
    ).first()
    return (row[0], row[1]) if row else None


async def look(session: AsyncSession, code: str) -> InviterOut:
    found = await _inviter(session, code)
    if found is None:
        raise NotFound("Це запрошення вже не діє.")
    return InviterOut(alias=found[1], bonus=FRIEND_BONUS)


async def join(session: AsyncSession, invitee_id: uuid.UUID, code: str | None) -> None:
    """Remembers who invited a new account. A bad code never stands in the way of signing up. The caller
    commits."""
    found = await _inviter(session, code) if code else None
    if found is not None:
        session.add(Referral(invitee_id=invitee_id, inviter_id=found[0]))
        await session.flush()


async def _settled_in(session: AsyncSession, invitee: User) -> bool:
    me = invitee.id
    if invitee.email_verified_at is None or not users.is_active(invitee):
        return False
    visits = select(func.count()).where(ActivityDay.user_id == me)
    works = select(func.count()).where(
        AuthorWork.user_id == me, AuthorWork.state == LedgerState.PUBLISHED, AuthorWork.words >= MIN_WORDS
    )
    comments = select(func.count()).where(
        Post.user_id == me, is_published(), func.char_length(Post.body) >= COMMENT_MIN_LENGTH
    )
    came, wrote, said = (
        await session.execute(
            select(visits.scalar_subquery(), works.scalar_subquery(), comments.scalar_subquery())
        )
    ).one()
    return bool(came >= VISITS and (wrote or said >= COMMENTS))


async def settle(session: AsyncSession, invitee_id: uuid.UUID) -> bool:
    """Pays both once the newcomer has settled in. Runs with the job that counts honours. The caller
    commits."""
    # Wallets are locked from the newer account to the older one, so two of these never wait for each other.
    await wallet.hold(session, invitee_id)
    row = (
        await session.scalars(
            select(Referral)
            .where(Referral.invitee_id == invitee_id, Referral.settled_at.is_(None))
            .with_for_update()
        )
    ).first()
    if row is None:
        return False
    invitee, inviter = await users.get(session, invitee_id), await users.get(session, row.inviter_id)
    if invitee is None or inviter is None or not users.is_active(inviter):
        return False
    if not await _settled_in(session, invitee):
        return False
    await wallet.hold(session, inviter.id)
    paid = await WalletRepository(session).count_since(inviter.id, REASON, _month_start())
    if paid >= MONTH_LIMIT:
        return False
    row.settled_at = datetime.now(UTC)
    for user, amount, reason, note, told in (
        (invitee, FRIEND_BONUS, WELCOME, "Бонус за запрошенням", "бонус за запрошенням"),
        (inviter, INVITER_BONUS, REASON, "Запрошений друг прижився", "запрошений друг прижився"),
    ):
        await wallet.apply(
            session, user.id, amount, TransactionKind.REWARD, reason, f"{reason}:{invitee_id}", note
        )
        await notify(
            session,
            [user.id],
            None,
            NotificationKind.SPARKS_ADJUSTED,
            group=f"{reason}:{invitee_id}",
            subject=f"{told}, +{amount}",
            link="/rewards",
        )
    # The inviter's achievements for friends are counted by a job of their own.
    await touched(session, inviter.id)
    return True
