"""Everyone signed in reads and writes. A message is edited by its author; it is deleted by its author or
a moderator."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Forbidden, Invalid, NotFound
from app.modules.achievements.signals import touched
from app.modules.audit import service as audit
from app.modules.chatroom.models import Channel, ChatroomMessage, ChatroomReaction, ChatroomRead
from app.modules.chatroom.schemas import ChatroomMessageOut
from app.modules.publications.schemas import AuthorOut
from app.modules.reactions import service as reactions
from app.modules.social.models import MessageReactionKind
from app.modules.social.schemas import MessageReactionOut, QuoteOut
from app.modules.users.models import Profile, User
from app.modules.users.permissions import Permission, permissions_of

SHOWN_PER_CHANNEL = 100


async def _outs(session: AsyncSession, user: User, rows: list[ChatroomMessage]) -> list[ChatroomMessageOut]:
    quoted_ids = {m.reply_to_id for m in rows if m.reply_to_id}
    quoted = {
        m.id: m
        for m in await session.scalars(select(ChatroomMessage).where(ChatroomMessage.id.in_(quoted_ids)))
    }
    senders = {m.sender_id for m in [*rows, *quoted.values()]}
    people = {
        p.user_id: p for p in await session.scalars(select(Profile).where(Profile.user_id.in_(senders)))
    }
    reactions: dict[uuid.UUID, dict[str, list[uuid.UUID]]] = {}
    for reaction in await session.scalars(
        select(ChatroomReaction)
        .where(ChatroomReaction.message_id.in_([m.id for m in rows]))
        .order_by(ChatroomReaction.kind)
    ):
        kinds = reactions.setdefault(reaction.message_id, {})
        kinds.setdefault(reaction.kind, []).append(reaction.user_id)

    moderator = Permission.COMMENT_MODERATE in permissions_of(user)
    out: list[ChatroomMessageOut] = []
    for m in rows:
        own = m.sender_id == user.id
        quote = quoted.get(m.reply_to_id) if m.reply_to_id else None
        out.append(
            ChatroomMessageOut(
                id=m.id,
                channel=Channel(m.channel),
                body=m.body,
                created_at=m.created_at,
                mine=own,
                edited=m.edited_at is not None,
                reply_to=QuoteOut(
                    id=quote.id,
                    body=quote.body[:160],
                    mine=quote.sender_id == user.id,
                    author=people[quote.sender_id].alias,
                )
                if quote
                else None,
                reactions=[
                    MessageReactionOut(kind=MessageReactionKind(kind), count=len(who), mine=user.id in who)
                    for kind, who in reactions.get(m.id, {}).items()
                ],
                author=AuthorOut.of(people[m.sender_id]),
                can_delete=own or moderator,
            )
        )
    return out


async def _message(session: AsyncSession, message_id: uuid.UUID) -> ChatroomMessage:
    message = await session.get(ChatroomMessage, message_id)
    if message is None:
        raise NotFound("Повідомлення не знайдено.")
    return message


def _text(body: str) -> str:
    text = body.strip()
    if not text:
        raise Invalid("Повідомлення не може бути порожнім.", "empty")
    return text


async def messages(session: AsyncSession, user: User) -> list[ChatroomMessageOut]:
    """The newest messages of every channel, oldest first."""
    rows: list[ChatroomMessage] = []
    for channel in Channel:
        rows += await session.scalars(
            select(ChatroomMessage)
            .where(ChatroomMessage.channel == channel)
            .order_by(ChatroomMessage.created_at.desc())
            .limit(SHOWN_PER_CHANNEL)
        )
    rows.sort(key=lambda m: m.created_at)
    return await _outs(session, user, rows)


async def send(
    session: AsyncSession, user: User, channel: Channel, body: str, reply_to: uuid.UUID | None
) -> ChatroomMessageOut:
    if reply_to is not None and (await _message(session, reply_to)).channel != channel:
        raise NotFound("Повідомлення не знайдено.")
    message = ChatroomMessage(
        channel=channel,
        sender_id=user.id,
        body=_text(body),
        reply_to_id=reply_to,
        created_at=datetime.now(UTC),
    )
    session.add(message)
    await touched(session, user.id)
    await session.commit()
    return (await _outs(session, user, [message]))[0]


async def edit(session: AsyncSession, user: User, message_id: uuid.UUID, body: str) -> ChatroomMessageOut:
    message = await _message(session, message_id)
    if message.sender_id != user.id:
        raise Forbidden("Можна редагувати лише власні повідомлення.")
    text = _text(body)
    if text != message.body:
        message.body, message.edited_at = text, datetime.now(UTC)
    await session.commit()
    return (await _outs(session, user, [message]))[0]


async def remove(session: AsyncSession, user: User, message_id: uuid.UUID) -> None:
    message = await _message(session, message_id)
    if message.sender_id != user.id:
        if Permission.COMMENT_MODERATE not in permissions_of(user):
            raise Forbidden()
        audit.record(session, user, "chat.delete", "chat_message", message.id, message.body[:80])
    await session.execute(delete(ChatroomMessage).where(ChatroomMessage.id == message.id))
    await session.commit()


async def react(
    session: AsyncSession, user: User, message_id: uuid.UUID, kind: MessageReactionKind | None
) -> ChatroomMessageOut:
    message = await _message(session, message_id)
    await reactions.require(session, user, kind)
    current = await session.get(ChatroomReaction, (message.id, user.id))
    if kind is None:
        if current is not None:
            await session.delete(current)
    elif current is None:
        session.add(ChatroomReaction(message_id=message.id, user_id=user.id, kind=kind))
    else:
        current.kind = kind
    await session.commit()
    return (await _outs(session, user, [message]))[0]


async def reads(session: AsyncSession, user: User) -> dict[Channel, datetime]:
    rows = await session.execute(
        select(ChatroomRead.channel, ChatroomRead.read_until).where(ChatroomRead.user_id == user.id)
    )
    return {Channel(channel): until for channel, until in rows}


async def read(session: AsyncSession, user: User, channel: Channel, until: datetime) -> None:
    """Marks never go back: a device that was asleep may tell of an older message later."""
    until = min(until, datetime.now(UTC))
    # On the first visit the other channels begin here too: their whole past is not news.
    await session.execute(
        insert(ChatroomRead)
        .values([{"user_id": user.id, "channel": each, "read_until": until} for each in Channel])
        .on_conflict_do_nothing()
    )
    mark = insert(ChatroomRead).values(user_id=user.id, channel=channel, read_until=until)
    await session.execute(
        mark.on_conflict_do_update(
            index_elements=[ChatroomRead.user_id, ChatroomRead.channel],
            set_={"read_until": func.greatest(ChatroomRead.read_until, mark.excluded.read_until)},
        )
    )
    await session.commit()
