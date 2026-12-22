"""Profile counts and private conversations. Posts are in `posts`, notifications in `inbox`."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.errors import Forbidden, Invalid, NotFound
from app.modules.communities import chat as community_chat
from app.modules.contests import qualifications
from app.modules.feedback import complaints, suggestions
from app.modules.follows.models import Follow
from app.modules.publications import service as publications
from app.modules.publications.schemas import AuthorOut
from app.modules.social import inbox
from app.modules.social.models import (
    Conversation,
    ConversationMember,
    Message,
    MessageReaction,
    MessageReactionKind,
    NotificationKind,
    Post,
)
from app.modules.social.notify import notify
from app.modules.social.schemas import (
    ConversationOut,
    CountsOut,
    MessageOut,
    MessageReactionOut,
    QuoteOut,
)
from app.modules.social.visibility import is_context_free, is_published
from app.modules.users.models import Profile, User
from app.modules.wallet import rewards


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
    await notify(session, [author_id], follower_id, NotificationKind.FOLLOW, group="follow")
    # Keyed by the follower: following again after unfollowing pays nothing.
    await rewards.award(session, author_id, "follower", str(follower_id))


async def counts(session: AsyncSession, user: User) -> CountsOut:
    notes = await inbox.unread_count(session, user)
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
    return CountsOut(
        notifications=notes,
        messages=(unread or 0) + await community_chat.unread_total(session, user),
        requests=await qualifications.waiting(session, user),
        complaints=await complaints.waiting(session, user),
        suggestions=await suggestions.waiting(session, user),
    )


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


async def _outs(session: AsyncSession, user: User, rows: list[Message]) -> list[MessageOut]:
    """The messages of one conversation as `user` sees them."""
    if not rows:
        return []
    other_read = await session.scalar(
        select(ConversationMember.last_read_at).where(
            ConversationMember.conversation_id == rows[0].conversation_id,
            ConversationMember.user_id != user.id,
        )
    )
    quoted_ids = {m.reply_to_id for m in rows if m.reply_to_id}
    quoted = {m.id: m for m in await session.scalars(select(Message).where(Message.id.in_(quoted_ids)))}
    reactions: dict[uuid.UUID, dict[str, list[uuid.UUID]]] = {}
    for reaction in await session.scalars(
        select(MessageReaction)
        .where(MessageReaction.message_id.in_([m.id for m in rows]))
        .order_by(MessageReaction.kind)
    ):
        people = reactions.setdefault(reaction.message_id, {})
        people.setdefault(reaction.kind, []).append(reaction.user_id)

    out: list[MessageOut] = []
    for m in rows:
        mine = m.sender_id == user.id
        quote = quoted.get(m.reply_to_id) if m.reply_to_id else None
        out.append(
            MessageOut(
                id=m.id,
                body=m.body,
                created_at=m.created_at,
                mine=mine,
                edited=m.edited_at is not None,
                read=mine and other_read is not None and other_read >= m.created_at,
                reply_to=QuoteOut(id=quote.id, body=quote.body[:160], mine=quote.sender_id == user.id)
                if quote
                else None,
                reactions=[
                    MessageReactionOut(
                        kind=MessageReactionKind(kind), count=len(people), mine=user.id in people
                    )
                    for kind, people in reactions.get(m.id, {}).items()
                ],
            )
        )
    return out


async def _message(
    session: AsyncSession, user: User, conversation_id: uuid.UUID, message_id: uuid.UUID
) -> Message:
    """A message of a conversation the person is in."""
    await _member(session, user, conversation_id)
    message = await session.scalar(
        select(Message).where(Message.id == message_id, Message.conversation_id == conversation_id)
    )
    if message is None:
        raise NotFound("Повідомлення не знайдено.")
    return message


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
    return await _outs(session, user, rows)


async def send(
    session: AsyncSession,
    user: User,
    conversation_id: uuid.UUID,
    body: str,
    reply_to: uuid.UUID | None = None,
) -> MessageOut:
    member = await _member(session, user, conversation_id)
    text = body.strip()
    if not text:
        raise Invalid("Повідомлення не може бути порожнім.", "empty")
    if reply_to is not None:
        await _message(session, user, conversation_id, reply_to)
    now = datetime.now(UTC)
    message = Message(
        conversation_id=conversation_id,
        sender_id=user.id,
        body=text,
        created_at=now,
        reply_to_id=reply_to,
    )
    session.add(message)
    await session.execute(
        update(Conversation).where(Conversation.id == conversation_id).values(last_message_at=now)
    )
    member.last_read_at = now
    await session.commit()
    return (await _outs(session, user, [message]))[0]


async def edit_message(
    session: AsyncSession, user: User, conversation_id: uuid.UUID, message_id: uuid.UUID, body: str
) -> MessageOut:
    message = await _message(session, user, conversation_id, message_id)
    if message.sender_id != user.id:
        raise Forbidden("Можна редагувати лише власні повідомлення.")
    text = body.strip()
    if not text:
        raise Invalid("Повідомлення не може бути порожнім.", "empty")
    if text != message.body:
        message.body = text
        message.edited_at = datetime.now(UTC)
    await session.commit()
    return (await _outs(session, user, [message]))[0]


async def delete_message(
    session: AsyncSession, user: User, conversation_id: uuid.UUID, message_id: uuid.UUID
) -> None:
    """Removes one's own message for both people."""
    message = await _message(session, user, conversation_id, message_id)
    if message.sender_id != user.id:
        raise Forbidden("Можна видаляти лише власні повідомлення.")
    await session.execute(delete(Message).where(Message.id == message_id))
    latest = await session.scalar(
        select(func.max(Message.created_at)).where(Message.conversation_id == conversation_id)
    )
    await session.execute(
        update(Conversation).where(Conversation.id == conversation_id).values(last_message_at=latest)
    )
    await session.commit()


async def react_to_message(
    session: AsyncSession,
    user: User,
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    kind: MessageReactionKind | None,
) -> MessageOut:
    message = await _message(session, user, conversation_id, message_id)
    current = await session.get(MessageReaction, (message_id, user.id))
    if kind is None:
        if current is not None:
            await session.delete(current)
    elif current is None:
        session.add(MessageReaction(message_id=message_id, user_id=user.id, kind=kind))
    else:
        current.kind = kind
    await session.commit()
    return (await _outs(session, user, [message]))[0]


async def read_conversation(session: AsyncSession, user: User, conversation_id: uuid.UUID) -> None:
    member = await _member(session, user, conversation_id)
    member.last_read_at = datetime.now(UTC)
    await session.commit()
