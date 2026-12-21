"""A community's chat: threads that its active members write in."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.modules.communities import service
from app.modules.communities.chat_schemas import ChatMessageOut, TopicOut
from app.modules.communities.models import (
    Community,
    CommunityMember,
    CommunityMessage,
    CommunityMessageReaction,
    CommunityTopic,
)
from app.modules.publications.schemas import AuthorOut
from app.modules.social.models import MessageReactionKind
from app.modules.social.schemas import MessageReactionOut, QuoteOut
from app.modules.users.models import Profile, User

MAX_TOPICS = 50


async def _inside(session: AsyncSession, user: User, slug: str) -> tuple[Community, CommunityMember]:
    """The chat is for active members only."""
    community, mine = await service.find(session, user, slug)
    if mine is None or service.rank_in(mine) < 0:
        raise Forbidden("Чат доступний лише учасникам спільноти.", "members_only")
    return community, mine


async def _topic(session: AsyncSession, community: Community, topic_id: uuid.UUID) -> CommunityTopic:
    topic = await session.get(CommunityTopic, topic_id)
    if topic is None or topic.community_id != community.id:
        raise NotFound("Гілку не знайдено.")
    return topic


async def _message(session: AsyncSession, topic: CommunityTopic, message_id: uuid.UUID) -> CommunityMessage:
    message = await session.get(CommunityMessage, message_id)
    if message is None or message.topic_id != topic.id:
        raise NotFound("Повідомлення не знайдено.")
    return message


async def _people(session: AsyncSession, ids: set[uuid.UUID]) -> dict[uuid.UUID, Profile]:
    rows = await session.scalars(select(Profile).where(Profile.user_id.in_(ids)))
    return {profile.user_id: profile for profile in rows}


async def _outs(
    session: AsyncSession, user: User, mine: CommunityMember, rows: list[CommunityMessage]
) -> list[ChatMessageOut]:
    quoted_ids = {m.reply_to_id for m in rows if m.reply_to_id}
    quoted = {
        m.id: m
        for m in await session.scalars(select(CommunityMessage).where(CommunityMessage.id.in_(quoted_ids)))
    }
    people = await _people(session, {m.sender_id for m in [*rows, *quoted.values()]})
    reactions: dict[uuid.UUID, dict[str, list[uuid.UUID]]] = {}
    for reaction in await session.scalars(
        select(CommunityMessageReaction)
        .where(CommunityMessageReaction.message_id.in_([m.id for m in rows]))
        .order_by(CommunityMessageReaction.kind)
    ):
        kinds = reactions.setdefault(reaction.message_id, {})
        kinds.setdefault(reaction.kind, []).append(reaction.user_id)

    out: list[ChatMessageOut] = []
    for m in rows:
        own = m.sender_id == user.id
        quote = quoted.get(m.reply_to_id) if m.reply_to_id else None
        out.append(
            ChatMessageOut(
                id=m.id,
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
                can_delete=own or service.is_staff(mine),
            )
        )
    return out


async def topics(session: AsyncSession, user: User, slug: str) -> list[TopicOut]:
    community, _ = await _inside(session, user, slug)
    latest = func.max(CommunityMessage.created_at)
    rows = (
        await session.execute(
            select(CommunityTopic, latest)
            .outerjoin(CommunityMessage, CommunityMessage.topic_id == CommunityTopic.id)
            .where(CommunityTopic.community_id == community.id)
            .group_by(CommunityTopic.id)
            .order_by(latest.desc().nulls_last(), CommunityTopic.created_at)
        )
    ).all()
    out: list[TopicOut] = []
    for topic, at in rows:
        last = (
            await session.scalars(
                select(CommunityMessage)
                .where(CommunityMessage.topic_id == topic.id)
                .order_by(CommunityMessage.created_at.desc())
                .limit(1)
            )
        ).first()
        author = (await _people(session, {last.sender_id}))[last.sender_id].alias if last else None
        out.append(
            TopicOut(
                id=topic.id,
                title=topic.title,
                last_message=last.body[:160] if last else None,
                last_author=author,
                last_message_at=at,
            )
        )
    return out


async def add_topic(session: AsyncSession, user: User, slug: str, title: str) -> TopicOut:
    community, mine = await _inside(session, user, slug)
    if not service.is_staff(mine):
        raise Forbidden("Гілки створюють власник, адміністратори та модератори.")
    count = await session.scalar(
        select(func.count()).select_from(CommunityTopic).where(CommunityTopic.community_id == community.id)
    )
    if (count or 0) >= MAX_TOPICS:
        raise Conflict("У спільноті вже забагато гілок.", "too_many_topics")
    topic = CommunityTopic(community_id=community.id, title=title)
    session.add(topic)
    await session.commit()
    return TopicOut(id=topic.id, title=title, last_message=None, last_author=None, last_message_at=None)


async def delete_topic(session: AsyncSession, user: User, slug: str, topic_id: uuid.UUID) -> None:
    community, mine = await _inside(session, user, slug)
    if not service.is_host(mine):
        raise Forbidden("Гілки видаляють власник та адміністратори.")
    topic = await _topic(session, community, topic_id)
    await session.execute(delete(CommunityTopic).where(CommunityTopic.id == topic.id))
    await session.commit()


async def messages(
    session: AsyncSession, user: User, slug: str, topic_id: uuid.UUID, limit: int
) -> list[ChatMessageOut]:
    """The newest `limit` messages, returned oldest first."""
    community, mine = await _inside(session, user, slug)
    topic = await _topic(session, community, topic_id)
    rows = list(
        await session.scalars(
            select(CommunityMessage)
            .where(CommunityMessage.topic_id == topic.id)
            .order_by(CommunityMessage.created_at.desc())
            .limit(limit)
        )
    )
    rows.reverse()
    return await _outs(session, user, mine, rows)


async def send(
    session: AsyncSession,
    user: User,
    slug: str,
    topic_id: uuid.UUID,
    body: str,
    reply_to: uuid.UUID | None,
) -> ChatMessageOut:
    community, mine = await _inside(session, user, slug)
    topic = await _topic(session, community, topic_id)
    text = body.strip()
    if not text:
        raise Invalid("Повідомлення не може бути порожнім.", "empty")
    if reply_to is not None:
        await _message(session, topic, reply_to)
    message = CommunityMessage(
        topic_id=topic.id, sender_id=user.id, body=text, created_at=datetime.now(UTC), reply_to_id=reply_to
    )
    session.add(message)
    await session.commit()
    return (await _outs(session, user, mine, [message]))[0]


async def edit(
    session: AsyncSession, user: User, slug: str, topic_id: uuid.UUID, message_id: uuid.UUID, body: str
) -> ChatMessageOut:
    community, mine = await _inside(session, user, slug)
    message = await _message(session, await _topic(session, community, topic_id), message_id)
    if message.sender_id != user.id:
        raise Forbidden("Можна редагувати лише власні повідомлення.")
    text = body.strip()
    if not text:
        raise Invalid("Повідомлення не може бути порожнім.", "empty")
    if text != message.body:
        message.body = text
        message.edited_at = datetime.now(UTC)
    await session.commit()
    return (await _outs(session, user, mine, [message]))[0]


async def remove(
    session: AsyncSession, user: User, slug: str, topic_id: uuid.UUID, message_id: uuid.UUID
) -> None:
    community, mine = await _inside(session, user, slug)
    message = await _message(session, await _topic(session, community, topic_id), message_id)
    if message.sender_id != user.id and not service.is_staff(mine):
        raise Forbidden()
    await session.execute(delete(CommunityMessage).where(CommunityMessage.id == message.id))
    await session.commit()


async def react(
    session: AsyncSession,
    user: User,
    slug: str,
    topic_id: uuid.UUID,
    message_id: uuid.UUID,
    kind: MessageReactionKind | None,
) -> ChatMessageOut:
    community, mine = await _inside(session, user, slug)
    message = await _message(session, await _topic(session, community, topic_id), message_id)
    current = await session.get(CommunityMessageReaction, (message.id, user.id))
    if kind is None:
        if current is not None:
            await session.delete(current)
    elif current is None:
        session.add(CommunityMessageReaction(message_id=message.id, user_id=user.id, kind=kind))
    else:
        current.kind = kind
    await session.commit()
    return (await _outs(session, user, mine, [message]))[0]
