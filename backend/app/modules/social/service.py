"""Notifications and private conversations. Posts are in `posts`."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlalchemy.sql.elements import ColumnElement

from app.core.errors import Forbidden, Invalid, NotFound
from app.modules.follows.models import Follow
from app.modules.publications import service as publications
from app.modules.publications.schemas import AuthorOut
from app.modules.social.models import (
    Conversation,
    ConversationMember,
    Message,
    Notification,
    NotificationKind,
    Post,
)
from app.modules.social.schemas import ConversationOut, CountsOut, MessageOut, NotificationOut
from app.modules.social.visibility import is_context_free, is_published, visible_posts
from app.modules.users.models import Profile, User, UserStatus
from app.modules.wallet import rewards


async def notify(
    session: AsyncSession,
    user_id: uuid.UUID,
    actor_id: uuid.UUID,
    kind: NotificationKind,
    post_id: uuid.UUID | None,
) -> None:
    """Nobody is told of what they did themselves. The caller commits."""
    if user_id == actor_id:
        return
    session.add(Notification(user_id=user_id, actor_id=actor_id, kind=kind, post_id=post_id))


async def profile_stats(session: AsyncSession, user_id: uuid.UUID) -> tuple[int, int]:
    """How many posts (without replies) the person has, and how many people they follow."""
    posts = await session.scalar(
        select(func.count())
        .select_from(Post)
        .where(Post.user_id == user_id, Post.parent_id.is_(None), is_context_free(), is_published())
    )
    following = await session.scalar(
        select(func.count()).select_from(Follow).where(Follow.follower_id == user_id)
    )
    return posts or 0, following or 0


# ---------------------------------------------------------------- notifications


async def notify_follow(session: AsyncSession, author_id: uuid.UUID, follower_id: uuid.UUID) -> None:
    """Called by the follows module for a new follow; the caller commits."""
    await notify(session, author_id, follower_id, NotificationKind.FOLLOW, None)
    # Keyed by the follower: following again after unfollowing pays nothing.
    await rewards.award(session, author_id, "follower", str(follower_id))


def _still_readable(user: User) -> ColumnElement[bool]:
    """A notification must not quote a post the reader can no longer open."""
    readable = visible_posts(user).with_only_columns(Post.id)
    return or_(Notification.post_id.is_(None), Notification.post_id.in_(readable))


async def notifications(session: AsyncSession, user: User, limit: int) -> list[NotificationOut]:
    owner = aliased(User)
    rows = (
        await session.scalars(
            select(Notification)
            .join(owner, owner.id == Notification.actor_id)
            .where(Notification.user_id == user.id, owner.status == UserStatus.ACTIVE, _still_readable(user))
            .order_by(Notification.created_at.desc())
            .limit(limit)
        )
    ).unique()
    return [
        NotificationOut(
            id=row.id,
            kind=NotificationKind(row.kind),
            actor=AuthorOut.of(row.actor),
            created_at=row.created_at,
            read=row.read_at is not None,
            post_id=row.post_id,
            snippet=row.post.body[:140] if row.post is not None else None,
            work_slug=row.post.work.slug if row.post is not None and row.post.work is not None else None,
            work_title=row.post.work.title if row.post is not None and row.post.work is not None else None,
        )
        for row in rows
    ]


async def read_notifications(session: AsyncSession, user: User, ids: list[uuid.UUID] | None) -> None:
    """Marks the given notifications read, or all of them when no ids are given."""
    statement = update(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))
    if ids is not None:
        statement = statement.where(Notification.id.in_(ids))
    await session.execute(statement.values(read_at=func.now()))
    await session.commit()


async def counts(session: AsyncSession, user: User) -> CountsOut:
    notes = await session.scalar(
        select(func.count())
        .select_from(Notification)
        .where(Notification.user_id == user.id, Notification.read_at.is_(None), _still_readable(user))
    )
    mine = aliased(ConversationMember)
    unread = await session.scalar(
        select(func.count())
        .select_from(Message)
        .join(mine, (mine.conversation_id == Message.conversation_id) & (mine.user_id == user.id))
        .where(
            Message.sender_id != user.id,
            or_(mine.last_read_at.is_(None), Message.created_at > mine.last_read_at),
        )
    )
    return CountsOut(notifications=notes or 0, messages=unread or 0)


# ---------------------------------------------------------------- conversations


async def _member(session: AsyncSession, user: User, conversation_id: uuid.UUID) -> ConversationMember:
    row = (
        await session.scalars(
            select(ConversationMember).where(
                ConversationMember.conversation_id == conversation_id, ConversationMember.user_id == user.id
            )
        )
    ).first()
    if row is None:
        raise NotFound("Розмову не знайдено.")
    return row


async def conversations(session: AsyncSession, user: User) -> list[ConversationOut]:
    mine = aliased(ConversationMember)
    other = aliased(ConversationMember)
    rows = (
        await session.execute(
            select(Conversation, Profile, mine.last_read_at)
            .join(mine, (mine.conversation_id == Conversation.id) & (mine.user_id == user.id))
            .join(other, (other.conversation_id == Conversation.id) & (other.user_id != user.id))
            .join(Profile, Profile.user_id == other.user_id)
            .where(Conversation.last_message_at.is_not(None))
            .order_by(Conversation.last_message_at.desc())
            .limit(100)
        )
    ).all()
    out: list[ConversationOut] = []
    for conversation, profile, last_read in rows:
        last = (
            await session.scalars(
                select(Message)
                .where(Message.conversation_id == conversation.id)
                .order_by(Message.created_at.desc())
                .limit(1)
            )
        ).first()
        unread_query = (
            select(func.count())
            .select_from(Message)
            .where(Message.conversation_id == conversation.id, Message.sender_id != user.id)
        )
        if last_read is not None:
            unread_query = unread_query.where(Message.created_at > last_read)
        out.append(
            ConversationOut(
                id=conversation.id,
                with_=AuthorOut.of(profile),
                last_message=last.body[:160] if last else None,
                last_message_at=conversation.last_message_at,
                last_mine=bool(last and last.sender_id == user.id),
                unread=(await session.scalar(unread_query)) or 0,
            )
        )
    return out


async def open_with(session: AsyncSession, user: User, slug: str) -> ConversationOut:
    """The conversation with a person, created on first use."""
    profile = await publications.author(session, slug)
    if profile.user_id == user.id:
        raise Invalid("Не можна писати самому собі.", "self_message")
    mine = aliased(ConversationMember)
    other = aliased(ConversationMember)
    existing = (
        await session.scalars(
            select(Conversation.id)
            .join(mine, (mine.conversation_id == Conversation.id) & (mine.user_id == user.id))
            .join(other, (other.conversation_id == Conversation.id) & (other.user_id == profile.user_id))
        )
    ).first()
    if existing is None:
        conversation = Conversation()
        session.add(conversation)
        await session.flush()
        session.add_all(
            [
                ConversationMember(conversation_id=conversation.id, user_id=user.id),
                ConversationMember(conversation_id=conversation.id, user_id=profile.user_id),
            ]
        )
        await session.commit()
        existing = conversation.id
    return await conversation_head(session, user, existing)


async def conversation_head(session: AsyncSession, user: User, conversation_id: uuid.UUID) -> ConversationOut:
    await _member(session, user, conversation_id)
    row = (
        await session.execute(
            select(Conversation, Profile)
            .join(ConversationMember, ConversationMember.conversation_id == Conversation.id)
            .join(Profile, Profile.user_id == ConversationMember.user_id)
            .where(Conversation.id == conversation_id, ConversationMember.user_id != user.id)
        )
    ).first()
    if row is None:
        raise NotFound("Розмову не знайдено.")
    conversation, profile = row
    return ConversationOut(
        id=conversation.id,
        with_=AuthorOut.of(profile),
        last_message=None,
        last_message_at=conversation.last_message_at,
        last_mine=False,
        unread=0,
    )


async def messages(
    session: AsyncSession, user: User, conversation_id: uuid.UUID, before: datetime | None, limit: int
) -> list[MessageOut]:
    """Newest `limit` messages before the cursor, returned oldest first."""
    await _member(session, user, conversation_id)
    query = select(Message).where(Message.conversation_id == conversation_id)
    if before is not None:
        query = query.where(Message.created_at < before)
    rows = list(await session.scalars(query.order_by(Message.created_at.desc()).limit(limit)))
    rows.reverse()
    return [
        MessageOut(id=m.id, body=m.body, created_at=m.created_at, mine=m.sender_id == user.id) for m in rows
    ]


async def send(session: AsyncSession, user: User, conversation_id: uuid.UUID, body: str) -> MessageOut:
    member = await _member(session, user, conversation_id)
    text = body.strip()
    if not text:
        raise Invalid("Повідомлення не може бути порожнім.", "empty")
    now = datetime.now(UTC)
    message = Message(conversation_id=conversation_id, sender_id=user.id, body=text, created_at=now)
    session.add(message)
    await session.execute(
        update(Conversation).where(Conversation.id == conversation_id).values(last_message_at=now)
    )
    member.last_read_at = now
    await session.commit()
    return MessageOut(id=message.id, body=message.body, created_at=now, mine=True)


async def edit_message(
    session: AsyncSession, user: User, conversation_id: uuid.UUID, message_id: uuid.UUID, body: str
) -> MessageOut:
    await _member(session, user, conversation_id)
    message = await session.scalar(
        select(Message).where(Message.id == message_id, Message.conversation_id == conversation_id)
    )
    if message is None:
        raise NotFound("Повідомлення не знайдено.")
    if message.sender_id != user.id:
        raise Forbidden("Можна редагувати лише власні повідомлення.")
    text = body.strip()
    if not text:
        raise Invalid("Повідомлення не може бути порожнім.", "empty")
    message.body = text
    await session.commit()
    return MessageOut(id=message.id, body=text, created_at=message.created_at, mine=True)


async def read_conversation(session: AsyncSession, user: User, conversation_id: uuid.UUID) -> None:
    member = await _member(session, user, conversation_id)
    member.last_read_at = datetime.now(UTC)
    await session.commit()
