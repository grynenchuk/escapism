"""Numbers about what a person does besides publishing, all read in one query.

Only what the database keeps for good is counted. Chats count by days and not by messages, and private
conversations only by how many there are: flooding earns nothing, and nobody's words are read.
"""

import uuid
from datetime import date
from typing import Any

from sqlalchemy import ColumnElement, Select, and_, func, or_, select, union
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.modules.achievements.models import UserAchievement
from app.modules.analytics.models import ActivityDay
from app.modules.auction.models import AuctionResult
from app.modules.chatroom.models import ChatroomMessage
from app.modules.communities.models import Community, CommunityMember, CommunityMessage, MemberStatus
from app.modules.events.models import Event, EventParticipant, EventStatus, ParticipantStatus
from app.modules.follows.models import Follow
from app.modules.publications.models import (
    BookCharacter,
    Chapter,
    ChapterStatus,
    Work,
    WorkFormat,
    WorkLike,
    WorkRepost,
    WorkSave,
    WorkStatus,
)
from app.modules.referrals.models import Referral
from app.modules.shop.models import InventoryItem, Rarity, ShopItem
from app.modules.social.models import Message, Post, PostLike
from app.modules.social.visibility import is_published
from app.modules.spotlight.models import WeekSpotlight
from app.modules.wallet.models import WalletTransaction
from app.modules.wallet.rewards import COMMENT_MIN_LENGTH

ZONE = "Europe/Kyiv"
# A chapter or a work shorter than this is a stub.
MIN_CHAPTER_WORDS = 50
MIN_WORK_WORDS = 5
# An event is held when at least this many people besides its organiser came.
MIN_GUESTS = 3
JACKPOTS = ("jackpot", "wheel_jackpot", "letter_gold")


def _open_work() -> ColumnElement[bool]:
    return and_(Work.status == WorkStatus.PUBLISHED, Work.hidden_at.is_(None))


def _most(per_one: Select[Any]) -> Select[Any]:
    """The largest of the counts, one for each row of the query."""
    found = per_one.subquery()
    return select(func.max(found.c[0]))


def _chat_days(user_id: uuid.UUID) -> Select[Any]:
    def days(message: type[ChatroomMessage] | type[CommunityMessage]) -> Select[Any]:
        day = func.date(func.timezone(ZONE, message.created_at)).label("day")
        return select(day).where(message.sender_id == user_id)

    return select(func.count()).select_from(union(days(ChatroomMessage), days(CommunityMessage)).subquery())


def _queries(me: uuid.UUID) -> dict[str, Select[Any]]:
    count = func.count()
    back, answered = aliased(Follow), aliased(Post)
    theirs = aliased(Message)

    def marks(mark: type[WorkLike] | type[WorkSave]) -> Select[Any]:
        joined = select(count).select_from(mark).join(Work, Work.id == mark.work_id)
        return joined.where(mark.user_id == me, Work.author_id != me)

    def played(reason: str) -> Select[Any]:
        return select(count).where(WalletTransaction.user_id == me, WalletTransaction.reason == reason)

    guests = (
        select(func.count())
        .where(
            EventParticipant.event_id == Event.id,
            EventParticipant.status == ParticipantStatus.GOING,
            EventParticipant.user_id != me,
        )
        .correlate(Event)
        .scalar_subquery()
    )
    return {
        "likes_given": marks(WorkLike),
        "saves": marks(WorkSave),
        "reactions_given": select(count)
        .select_from(PostLike)
        .join(Post, Post.id == PostLike.post_id)
        .where(PostLike.user_id == me, Post.user_id != me),
        "following": select(count).where(Follow.follower_id == me),
        "friends": select(count)
        .select_from(Follow)
        .join(back, and_(back.follower_id == Follow.author_id, back.author_id == Follow.follower_id))
        .where(Follow.follower_id == me),
        "replies": select(count)
        .select_from(Post)
        .join(answered, answered.id == Post.parent_id)
        .where(
            Post.user_id == me,
            answered.user_id != me,
            is_published(),
            func.char_length(Post.body) >= COMMENT_MIN_LENGTH,
        ),
        "commenters": select(func.count(func.distinct(Post.user_id)))
        .join(Work, Work.id == Post.work_id)
        .where(Work.author_id == me, Post.user_id != me, is_published(), _open_work()),
        "reposted": select(count)
        .select_from(WorkRepost)
        .join(Work, Work.id == WorkRepost.work_id)
        .where(Work.author_id == me, WorkRepost.user_id != me, _open_work()),
        "best_work": _most(
            select(func.count())
            .select_from(WorkLike)
            .join(Work, Work.id == WorkLike.work_id)
            .where(Work.author_id == me, WorkLike.user_id != me, _open_work())
            .group_by(WorkLike.work_id)
        ),
        "views": select(func.sum(Work.view_count)).where(Work.author_id == me, _open_work()),
        "genres": select(func.count(func.distinct(Work.category_id))).where(
            Work.author_id == me, _open_work(), Work.word_count >= MIN_WORK_WORDS
        ),
        "chapters": select(count)
        .select_from(Chapter)
        .join(Work, Work.id == Chapter.work_id)
        .where(
            Work.author_id == me,
            _open_work(),
            Chapter.status == ChapterStatus.PUBLISHED,
            Chapter.word_count >= MIN_CHAPTER_WORDS,
        ),
        "books": select(count).where(
            Work.author_id == me,
            _open_work(),
            Work.format == WorkFormat.BOOK,
            Work.word_count >= MIN_CHAPTER_WORDS,
        ),
        "characters": select(count)
        .select_from(BookCharacter)
        .join(Work, Work.id == BookCharacter.work_id)
        .where(Work.author_id == me, BookCharacter.description != ""),
        "communities": select(count).where(
            CommunityMember.user_id == me, CommunityMember.status == MemberStatus.ACTIVE
        ),
        "circle": _most(
            select(func.count())
            .select_from(CommunityMember)
            .join(Community, Community.id == CommunityMember.community_id)
            .where(
                Community.owner_id == me,
                CommunityMember.user_id != me,
                CommunityMember.status == MemberStatus.ACTIVE,
            )
            .group_by(Community.id)
        ),
        "events_hosted": select(count)
        .select_from(Event)
        .where(
            Event.organizer_id == me,
            Event.status == EventStatus.PUBLISHED,
            Event.starts_at <= func.now(),
            guests >= MIN_GUESTS,
        ),
        "chat_days": _chat_days(me),
        "dialogues": select(func.count(func.distinct(Message.conversation_id))).where(
            Message.sender_id == me,
            select(theirs.id)
            .where(theirs.conversation_id == Message.conversation_id, theirs.sender_id != me)
            .correlate(Message)
            .exists(),
        ),
        "letters": played("letter"),
        "spins": played("wheel"),
        "full_months": played("month_all"),
        "invited": select(count).where(Referral.inviter_id == me, Referral.settled_at.is_not(None)),
        "jackpots": select(count).where(
            WalletTransaction.user_id == me,
            WalletTransaction.reason.in_(("lottery", "wheel_prize", "letter")),
            # The note is the code of the prize, then what came with it.
            or_(*(func.split_part(WalletTransaction.note, "|", 1) == code for code in JACKPOTS)),
        ),
        "collection": select(count).where(InventoryItem.user_id == me),
        "treasures": select(count)
        .select_from(InventoryItem)
        .join(ShopItem, ShopItem.id == InventoryItem.item_id)
        .where(InventoryItem.user_id == me, ShopItem.rarity.in_((Rarity.LEGENDARY, Rarity.MYTHIC))),
        # Chosen by the readers, or won at the auction.
        "author_weeks": select(
            select(count).where(AuctionResult.winner_id == me).scalar_subquery()
            + select(count).where(WeekSpotlight.author_id == me).scalar_subquery()
        ),
        "honours": select(count).where(UserAchievement.user_id == me, UserAchievement.revoked_at.is_(None)),
    }


async def tally(session: AsyncSession, user_id: uuid.UUID) -> dict[str, int]:
    queries = _queries(user_id)
    row = (await session.execute(select(*(query.scalar_subquery() for query in queries.values())))).one()
    return {name: int(value or 0) for name, value in zip(queries, row, strict=True)}


async def visited_days(session: AsyncSession, user_id: uuid.UUID) -> list[date]:
    return list(await session.scalars(select(ActivityDay.day).where(ActivityDay.user_id == user_id)))
