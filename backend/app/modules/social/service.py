"""Profile counts and private conversations. Posts are in `posts`, notifications in `inbox`."""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Literal

from sqlalchemy import delete, func, or_, select, true, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlalchemy.sql.elements import ColumnElement

from app.core.errors import Forbidden, Invalid, NotFound
from app.modules.achievements.signals import touched
from app.modules.communities import chat as community_chat
from app.modules.contests import qualifications
from app.modules.feedback import complaints, suggestions
from app.modules.follows.models import Follow
from app.modules.media import service as media_service
from app.modules.media.models import Media, MediaPurpose
from app.modules.media.schemas import MediaOut, media_url
from app.modules.publications import service as publications
from app.modules.publications.schemas import AuthorOut
from app.modules.reactions import service as reactions
from app.modules.social import inbox
from app.modules.social.cards import cards, post_in
from app.modules.social.models import (
    Conversation,
    ConversationMember,
    Message,
    MessageReaction,
    MessageReactionKind,
    NotificationKind,
    Post,
)
from app.modules.social.notify import notify, reacted
from app.modules.social.schemas import (
    AttachmentOut,
    ConversationOut,
    CountsOut,
    MessageOut,
    MessageReactionOut,
    QuoteOut,
)
from app.modules.social.visibility import is_context_free, is_published, visible_posts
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


async def comment_counts(
    session: AsyncSession, work_ids: Sequence[uuid.UUID], viewer: User | None
) -> dict[uuid.UUID, int]:
    """How many comments each work has: those the viewer may read, and the replies to them."""
    comments = (
        visible_posts(viewer)
        .where(Post.work_id.in_(work_ids), Post.parent_id.is_(None), is_context_free())
        .with_only_columns(Post.id, Post.work_id, maintain_column_froms=True)
        .subquery()
    )
    rows = await session.execute(select(comments.c.work_id, func.count()).group_by(comments.c.work_id))
    found = {work_id: count for work_id, count in rows.all()}
    replies = await session.execute(
        select(comments.c.work_id, func.count())
        .select_from(comments)
        .join(Post, Post.parent_id == comments.c.id)
        .where(is_published())
        .group_by(comments.c.work_id)
    )
    for work_id, count in replies.all():
        found[work_id] = found.get(work_id, 0) + count
    return found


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
            or_(mine.cleared_at.is_(None), Message.created_at > mine.cleared_at),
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


def _kept(member: ConversationMember) -> ColumnElement[bool]:
    """The messages this person has not deleted together with the conversation."""
    return true() if member.cleared_at is None else Message.created_at > member.cleared_at


async def conversations(session: AsyncSession, user: User) -> list[ConversationOut]:
    mine = aliased(ConversationMember)
    other = aliased(ConversationMember)
    rows = (
        await session.execute(
            select(Conversation, Profile, mine)
            .join(mine, (mine.conversation_id == Conversation.id) & (mine.user_id == user.id))
            .join(other, (other.conversation_id == Conversation.id) & (other.user_id != user.id))
            .join(Profile, Profile.user_id == other.user_id)
            .where(
                Conversation.last_message_at.is_not(None),
                or_(mine.cleared_at.is_(None), Conversation.last_message_at > mine.cleared_at),
            )
            .order_by(Conversation.last_message_at.desc())
            .limit(100)
        )
    ).all()
    out: list[ConversationOut] = []
    for conversation, profile, member in rows:
        last = (
            await session.scalars(
                select(Message)
                .where(Message.conversation_id == conversation.id, _kept(member))
                .order_by(Message.created_at.desc())
                .limit(1)
            )
        ).first()
        unread_query = (
            select(func.count())
            .select_from(Message)
            .where(Message.conversation_id == conversation.id, Message.sender_id != user.id, _kept(member))
        )
        if member.last_read_at is not None:
            unread_query = unread_query.where(Message.created_at > member.last_read_at)
        out.append(
            ConversationOut(
                id=conversation.id,
                with_=AuthorOut.of(profile),
                last_message=_summary(last, await _attachment_kind(session, last)) if last else None,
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
    member = await _member(session, user, conversation_id)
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
        read_until=member.last_read_at,
    )


def _kind(content_type: str) -> Literal["image", "audio"]:
    return "audio" if content_type.startswith("audio/") else "image"


def _summary(message: Message, kind: str | None) -> str:
    """The words of a message, or what it carries when it has none. For quotes and the list."""
    if message.body or kind is None:
        return message.body[:160]
    return "🎤 Голосове повідомлення" if kind == "audio" else "📷 Фото"


async def _attachment_kind(session: AsyncSession, message: Message) -> str | None:
    if message.attachment_id is None:
        return None
    found = await media_service.find(session, [message.attachment_id])
    return _kind(found[0].content_type) if found else None


async def upload_attachment(
    session: AsyncSession, user: User, conversation_id: uuid.UUID, declared: str, data: bytes
) -> MediaOut:
    await _member(session, user, conversation_id)
    return await media_service.upload(session, user, declared, data, MediaPurpose.MESSAGE)


async def _may_read_attachment(session: AsyncSession, viewer: User | None, media_id: uuid.UUID) -> bool:
    """A file of a private message is for the two people of the conversation alone."""
    if viewer is None:
        return False
    found = await session.scalar(
        select(Message.id)
        .join(ConversationMember, ConversationMember.conversation_id == Message.conversation_id)
        .where(Message.attachment_id == media_id, ConversationMember.user_id == viewer.id)
    )
    return found is not None


media_service.register_reader(MediaPurpose.MESSAGE, _may_read_attachment)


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
    member = await _member(session, user, rows[0].conversation_id)
    quoted_ids = {m.reply_to_id for m in rows if m.reply_to_id}
    quotes = await session.scalars(select(Message).where(Message.id.in_(quoted_ids), _kept(member)))
    quoted = {m.id: m for m in quotes}
    attached = [m.attachment_id for m in [*rows, *quoted.values()] if m.attachment_id]
    files: dict[uuid.UUID, Media] = {f.id: f for f in await media_service.find(session, attached)}

    def kind_of(message: Message) -> Literal["image", "audio"] | None:
        found = files.get(message.attachment_id) if message.attachment_id else None
        return _kind(found.content_type) if found else None

    def attachment(message: Message) -> AttachmentOut | None:
        found = files.get(message.attachment_id) if message.attachment_id else None
        if found is None:
            return None
        return AttachmentOut(
            kind=_kind(found.content_type),
            url=media_url(found.id),
            width=found.width,
            height=found.height,
            seconds=message.attachment_seconds,
        )

    posts = await cards(session, user, [m.body for m in rows])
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
                reply_to=QuoteOut(
                    id=quote.id, body=_summary(quote, kind_of(quote)), mine=quote.sender_id == user.id
                )
                if quote
                else None,
                attachment=attachment(m),
                post=posts.get(about) if (about := post_in(m.body)) else None,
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
    member = await _member(session, user, conversation_id)
    message = await session.scalar(
        select(Message).where(
            Message.id == message_id, Message.conversation_id == conversation_id, _kept(member)
        )
    )
    if message is None:
        raise NotFound("Повідомлення не знайдено.")
    return message


async def messages(
    session: AsyncSession, user: User, conversation_id: uuid.UUID, before: datetime | None, limit: int
) -> list[MessageOut]:
    """Newest `limit` messages before the cursor, returned oldest first."""
    member = await _member(session, user, conversation_id)
    query = select(Message).where(Message.conversation_id == conversation_id, _kept(member))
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
    attachment_id: uuid.UUID | None = None,
    seconds: int | None = None,
) -> MessageOut:
    member = await _member(session, user, conversation_id)
    text = body.strip()
    if not text and attachment_id is None:
        raise Invalid("Повідомлення не може бути порожнім.", "empty")
    if attachment_id is not None:
        # One's own upload, made for a message and not sent yet: nothing else can be passed on here.
        found = await media_service.find(session, [attachment_id])
        used = await session.scalar(select(Message.id).where(Message.attachment_id == attachment_id))
        if not found or found[0].owner_id != user.id or found[0].purpose != MediaPurpose.MESSAGE or used:
            raise Invalid("Цей файл не можна надіслати.", "bad_attachment")
        if _kind(found[0].content_type) != "audio":
            seconds = None
    else:
        seconds = None
    if reply_to is not None:
        await _message(session, user, conversation_id, reply_to)
    now = datetime.now(UTC)
    message = Message(
        conversation_id=conversation_id,
        sender_id=user.id,
        body=text,
        created_at=now,
        reply_to_id=reply_to,
        attachment_id=attachment_id,
        attachment_seconds=seconds,
    )
    session.add(message)
    await session.execute(
        update(Conversation).where(Conversation.id == conversation_id).values(last_message_at=now)
    )
    member.last_read_at = now
    await touched(session, user.id)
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
    attachment_id = message.attachment_id
    await session.execute(delete(Message).where(Message.id == message_id))
    # A removed picture or recording does not wait for the clean-up.
    if attachment_id is not None:
        await media_service.discard(session, await media_service.find(session, [attachment_id]))
    latest = await session.scalar(
        select(func.max(Message.created_at)).where(Message.conversation_id == conversation_id)
    )
    await session.execute(
        update(Conversation).where(Conversation.id == conversation_id).values(last_message_at=latest)
    )
    await session.commit()


async def delete_conversation(session: AsyncSession, user: User, conversation_id: uuid.UUID) -> None:
    """Takes the conversation away from this person only; the other keeps theirs. A new message brings it
    back without the old ones. What both have deleted is removed for good."""
    # In one order, so that two people deleting at once do not wait for each other.
    members = (
        await session.scalars(
            select(ConversationMember)
            .where(ConversationMember.conversation_id == conversation_id)
            .order_by(ConversationMember.user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    ).all()
    mine = next((member for member in members if member.user_id == user.id), None)
    if mine is None:
        raise NotFound("Розмову не знайдено.")
    mine.cleared_at = datetime.now(UTC)
    cleared = [member.cleared_at for member in members if member.cleared_at is not None]
    if len(cleared) == len(members):
        gone = (Message.conversation_id == conversation_id, Message.created_at <= min(cleared))
        attached = await session.scalars(
            select(Message.attachment_id).where(*gone, Message.attachment_id.is_not(None))
        )
        files = [media_id for media_id in attached if media_id is not None]
        await session.execute(delete(Message).where(*gone))
        if files:
            await media_service.discard(session, await media_service.find(session, files))
    await session.commit()


async def react_to_message(
    session: AsyncSession,
    user: User,
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    kind: MessageReactionKind | None,
) -> MessageOut:
    message = await _message(session, user, conversation_id, message_id)
    await reactions.require(session, user, kind)
    current = await session.get(MessageReaction, (message_id, user.id))
    if kind is None:
        if current is not None:
            await session.delete(current)
    elif current is None:
        session.add(MessageReaction(message_id=message_id, user_id=user.id, kind=kind))
    else:
        current.kind = kind
    link = f"/messages/{conversation_id}?message={message.id}"
    await reacted(session, user.id, message.sender_id, message.id, kind, link=link)
    await session.commit()
    return (await _outs(session, user, [message]))[0]


async def read_conversation(session: AsyncSession, user: User, conversation_id: uuid.UUID) -> None:
    member = await _member(session, user, conversation_id)
    member.last_read_at = datetime.now(UTC)
    await session.commit()
