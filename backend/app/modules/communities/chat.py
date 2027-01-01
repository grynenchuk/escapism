"""A community's chat: threads that its active members write in."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import Select, and_, delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.modules.achievements.signals import touched
from app.modules.communities import service
from app.modules.communities.chat_schemas import ChatMessageOut, GroupChatOut, TopicOut, TopicUpdate
from app.modules.communities.models import (
    Community,
    CommunityMember,
    CommunityMessage,
    CommunityMessageReaction,
    CommunityMute,
    CommunityTopic,
    CommunityTopicRead,
    MemberRole,
    MemberStatus,
)
from app.modules.communities.schemas import image_url
from app.modules.discipline import service as discipline
from app.modules.publications.schemas import AuthorOut
from app.modules.reactions import service as reactions
from app.modules.social.cards import cards, post_in
from app.modules.social.mentions import newly_named
from app.modules.social.models import MessageReactionKind, Notification, NotificationKind
from app.modules.social.notify import notify, reacted, reword
from app.modules.social.schemas import MessageReactionOut, QuoteOut
from app.modules.users.models import Profile, User, UserStatus

MAX_TOPICS = 50
MOST_SUGGESTED = 8
MOST_PINNED = 20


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

    posts = await cards(session, user, [m.body for m in rows])
    community_id, staff = mine.community_id, service.is_staff(mine)
    senders = {m.sender_id for m in rows}
    members = await session.scalars(
        select(CommunityMember).where(
            CommunityMember.community_id == community_id,
            CommunityMember.user_id.in_(senders),
            CommunityMember.status == MemberStatus.ACTIVE,
        )
    )
    roles = {member.user_id: MemberRole(member.role) for member in members}
    muted = await _muted(session, community_id, senders) if staff else {}

    out: list[ChatMessageOut] = []
    for m in rows:
        role = roles.get(m.sender_id)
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
                can_delete=own or staff,
                post=posts.get(about) if (about := post_in(m.body)) else None,
                role=role,
                pinned=m.pinned_at is not None,
                can_pin=staff,
                can_mute=staff and not own and (role is None or service.RANK[role] < service.rank_in(mine)),
                muted=m.sender_id in muted,
            )
        )
    return out


async def _muted(
    session: AsyncSession, community_id: uuid.UUID, people: set[uuid.UUID]
) -> dict[uuid.UUID, datetime]:
    """Who of these people is asked to keep silent now, and until when."""
    rows = await session.execute(
        select(CommunityMute.user_id, CommunityMute.until).where(
            CommunityMute.community_id == community_id,
            CommunityMute.user_id.in_(people),
            CommunityMute.until > datetime.now(UTC),
        )
    )
    return {user_id: until for user_id, until in rows}


async def _require_writing(
    session: AsyncSession, user: User, mine: CommunityMember, topic: CommunityTopic
) -> None:
    if service.is_staff(mine):
        return
    if topic.staff_only:
        raise Forbidden("У цій гілці пишуть лише керівники спільноти.", "staff_only")
    if await _muted(session, mine.community_id, {user.id}):
        raise Forbidden("Керівники спільноти попросили тебе трохи помовчати.", "muted")


def _unread_messages(user: User) -> Select[tuple[uuid.UUID]]:
    """Messages of others that an active member has not read: newer than what they read of the thread, or
    than their joining if they never opened it."""
    return (
        select(CommunityMessage.topic_id)
        .join(CommunityTopic, CommunityTopic.id == CommunityMessage.topic_id)
        .join(
            CommunityMember,
            and_(
                CommunityMember.community_id == CommunityTopic.community_id,
                CommunityMember.user_id == user.id,
                CommunityMember.status == MemberStatus.ACTIVE,
            ),
        )
        .outerjoin(
            CommunityTopicRead,
            and_(CommunityTopicRead.topic_id == CommunityTopic.id, CommunityTopicRead.user_id == user.id),
        )
        .where(
            CommunityMessage.sender_id != user.id,
            CommunityMessage.created_at
            > func.coalesce(CommunityTopicRead.read_at, CommunityMember.joined_at),
        )
    )


async def _unread_by_topic(
    session: AsyncSession, user: User, topic_ids: list[uuid.UUID]
) -> dict[uuid.UUID, int]:
    if not topic_ids:
        return {}
    rows = await session.execute(
        _unread_messages(user)
        .where(CommunityMessage.topic_id.in_(topic_ids))
        .with_only_columns(CommunityMessage.topic_id, func.count())
        .group_by(CommunityMessage.topic_id)
    )
    return {topic_id: count for topic_id, count in rows}


async def topics(session: AsyncSession, user: User, slug: str) -> list[TopicOut]:
    community, mine = await _inside(session, user, slug)
    latest = func.max(CommunityMessage.created_at)
    rows = (
        await session.execute(
            select(CommunityTopic, latest, CommunityTopicRead.read_at)
            .outerjoin(CommunityMessage, CommunityMessage.topic_id == CommunityTopic.id)
            .outerjoin(
                CommunityTopicRead,
                and_(
                    CommunityTopicRead.topic_id == CommunityTopic.id,
                    CommunityTopicRead.user_id == user.id,
                ),
            )
            .where(CommunityTopic.community_id == community.id)
            .group_by(CommunityTopic.id, CommunityTopicRead.read_at)
            .order_by(latest.desc().nulls_last(), CommunityTopic.created_at)
        )
    ).all()
    unread = await _unread_by_topic(session, user, [topic.id for topic, _, _ in rows])
    staff = service.is_staff(mine)
    muted = None if staff else (await _muted(session, community.id, {user.id})).get(user.id)
    out: list[TopicOut] = []
    for topic, at, read_at in rows:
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
                unread=unread.get(topic.id, 0),
                read_until=read_at or mine.joined_at,
                staff_only=topic.staff_only,
                can_write=staff or not (topic.staff_only or muted),
                muted_until=muted,
            )
        )
    return out


async def add_topic(session: AsyncSession, user: User, slug: str, title: str) -> TopicOut:
    await discipline.ensure_may_write(session, user)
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


async def update_topic(
    session: AsyncSession, user: User, slug: str, topic_id: uuid.UUID, body: TopicUpdate
) -> None:
    community, mine = await _inside(session, user, slug)
    if not service.is_host(mine):
        raise Forbidden("Гілки змінюють власник та адміністратори.")
    topic = await _topic(session, community, topic_id)
    if body.title is not None:
        topic.title = body.title
    if body.staff_only is not None:
        topic.staff_only = body.staff_only
    await session.commit()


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
    await discipline.ensure_may_write(session, user)
    community, mine = await _inside(session, user, slug)
    topic = await _topic(session, community, topic_id)
    await _require_writing(session, user, mine, topic)
    text = body.strip()
    if not text:
        raise Invalid("Повідомлення не може бути порожнім.", "empty")
    if reply_to is not None:
        await _message(session, topic, reply_to)
    message = CommunityMessage(
        topic_id=topic.id, sender_id=user.id, body=text, created_at=datetime.now(UTC), reply_to_id=reply_to
    )
    session.add(message)
    await session.flush()
    await _tell_mentioned(session, community, user, message, "")
    # What one has just written is read by oneself.
    await _read(session, user, topic.id)
    await touched(session, user.id)
    await session.commit()
    return (await _outs(session, user, mine, [message]))[0]


async def edit(
    session: AsyncSession, user: User, slug: str, topic_id: uuid.UUID, message_id: uuid.UUID, body: str
) -> ChatMessageOut:
    community, mine = await _inside(session, user, slug)
    topic = await _topic(session, community, topic_id)
    message = await _message(session, topic, message_id)
    await _require_writing(session, user, mine, topic)
    if message.sender_id != user.id:
        raise Forbidden("Можна редагувати лише власні повідомлення.")
    text = body.strip()
    if not text:
        raise Invalid("Повідомлення не може бути порожнім.", "empty")
    if text != message.body:
        before, message.body = message.body, text
        message.edited_at = datetime.now(UTC)
        await reword(session, f"chat-mention:{message.id}", text)
        await _tell_mentioned(session, community, user, message, before)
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
    # Nobody is left with a notification about words that are gone.
    await session.execute(delete(Notification).where(Notification.group_key == f"chat-mention:{message.id}"))
    await session.commit()


async def pins(session: AsyncSession, user: User, slug: str, topic_id: uuid.UUID) -> list[ChatMessageOut]:
    """What the staff keep in sight, the latest pinned first."""
    community, mine = await _inside(session, user, slug)
    topic = await _topic(session, community, topic_id)
    rows = await session.scalars(
        select(CommunityMessage)
        .where(CommunityMessage.topic_id == topic.id, CommunityMessage.pinned_at.is_not(None))
        .order_by(CommunityMessage.pinned_at.desc())
        .limit(MOST_PINNED)
    )
    return await _outs(session, user, mine, list(rows))


async def pin(
    session: AsyncSession, user: User, slug: str, topic_id: uuid.UUID, message_id: uuid.UUID, pinned: bool
) -> None:
    community, mine = await _inside(session, user, slug)
    if not service.is_staff(mine):
        raise Forbidden("Закріплюють ті, хто керує.", "not_staff")
    topic = await _topic(session, community, topic_id)
    message = await _message(session, topic, message_id)
    if pinned and message.pinned_at is None:
        count = await session.scalar(
            select(func.count())
            .select_from(CommunityMessage)
            .where(CommunityMessage.topic_id == topic.id, CommunityMessage.pinned_at.is_not(None))
        )
        if (count or 0) >= MOST_PINNED:
            raise Conflict("Закріплено вже забагато. Відкріпи щось давніше.", "too_many_pins")
        message.pinned_at = datetime.now(UTC)
    elif not pinned:
        message.pinned_at = None
    await session.commit()


async def mute(session: AsyncSession, user: User, slug: str, user_slug: str, hours: int | None) -> None:
    """Asks someone of a lower rank to keep silent in the chat for `hours`; without them, lifts it."""
    community, mine = await _inside(session, user, slug)
    if not service.is_staff(mine):
        raise Forbidden("Тишу оголошують ті, хто керує.", "not_staff")
    target = await session.scalar(select(Profile.user_id).where(Profile.slug == user_slug))
    if target is None:
        raise NotFound("Учасника не знайдено.")
    member = await session.get(CommunityMember, (community.id, target))
    if target == user.id or service.rank_in(member) >= service.rank_in(mine):
        raise Forbidden("Не можна заглушити людину з такою самою або вищою роллю.", "rank")
    if hours is None:
        await session.execute(
            delete(CommunityMute).where(
                CommunityMute.community_id == community.id, CommunityMute.user_id == target
            )
        )
    else:
        until = datetime.now(UTC) + timedelta(hours=hours)
        await session.execute(
            insert(CommunityMute)
            .values(community_id=community.id, user_id=target, until=until)
            .on_conflict_do_update(index_elements=["community_id", "user_id"], set_={"until": until})
        )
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
    await reactions.require(session, user, kind)
    current = await session.get(CommunityMessageReaction, (message.id, user.id))
    if kind is None:
        if current is not None:
            await session.delete(current)
    elif current is None:
        session.add(CommunityMessageReaction(message_id=message.id, user_id=user.id, kind=kind))
    else:
        current.kind = kind
    link = f"/messages/c/{community.slug}/{topic_id}?message={message.id}"
    await reacted(session, user.id, message.sender_id, message.id, kind, link=link, words=message.body)
    await session.commit()
    return (await _outs(session, user, mine, [message]))[0]


async def _tell_mentioned(
    session: AsyncSession, community: Community, sender: User, message: CommunityMessage, before: str
) -> None:
    """Members named with an @ are told once; a name already in the earlier text is not told again."""
    named = await newly_named(session, message.body, before)
    if not named:
        return
    found = await session.scalars(
        select(CommunityMember.user_id).where(
            CommunityMember.user_id.in_(named),
            CommunityMember.community_id == community.id,
            CommunityMember.status == MemberStatus.ACTIVE,
        )
    )
    await notify(
        session,
        set(found),
        sender.id,
        NotificationKind.MENTION,
        group=f"chat-mention:{message.id}",
        community_id=community.id,
        subject=community.name,
        note=message.body,
        link=f"/messages/c/{community.slug}/{message.topic_id}?message={message.id}",
    )


async def _read(session: AsyncSession, user: User, topic_id: uuid.UUID) -> None:
    now = datetime.now(UTC)
    await session.execute(
        insert(CommunityTopicRead)
        .values(topic_id=topic_id, user_id=user.id, read_at=now)
        .on_conflict_do_update(index_elements=["topic_id", "user_id"], set_={"read_at": now})
    )


async def read_topic(session: AsyncSession, user: User, slug: str, topic_id: uuid.UUID) -> None:
    community, _ = await _inside(session, user, slug)
    topic = await _topic(session, community, topic_id)
    await _read(session, user, topic.id)
    await session.commit()


async def mentionable(session: AsyncSession, user: User, slug: str, q: str) -> list[AuthorOut]:
    """Members to suggest while someone types @ in the chat."""
    community, _ = await _inside(session, user, slug)
    query = (
        select(Profile)
        .join(User, User.id == Profile.user_id)
        .join(
            CommunityMember,
            and_(
                CommunityMember.user_id == Profile.user_id,
                CommunityMember.community_id == community.id,
                CommunityMember.status == MemberStatus.ACTIVE,
            ),
        )
        .where(Profile.user_id != user.id, User.status == UserStatus.ACTIVE)
        .order_by(Profile.alias)
        .limit(MOST_SUGGESTED)
    )
    if text := q.strip().removeprefix("@"):
        escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        query = query.where(
            Profile.alias.ilike(pattern, escape="\\") | Profile.slug.ilike(pattern, escape="\\")
        )
    return [AuthorOut.of(profile) for profile in await session.scalars(query)]


async def group_chats(session: AsyncSession, user: User) -> list[GroupChatOut]:
    """The chats of every community the person belongs to, the liveliest first."""
    rows = (
        await session.execute(
            select(Community, CommunityMember)
            .join(CommunityMember, CommunityMember.community_id == Community.id)
            .where(CommunityMember.user_id == user.id, CommunityMember.status == MemberStatus.ACTIVE)
        )
    ).all()
    if not rows:
        return []
    ids = [community.id for community, _ in rows]
    threads: dict[uuid.UUID, list[uuid.UUID]] = {}
    for community_id, topic_id in await session.execute(
        select(CommunityTopic.community_id, CommunityTopic.id)
        .where(CommunityTopic.community_id.in_(ids))
        .order_by(CommunityTopic.created_at)
    ):
        threads.setdefault(community_id, []).append(topic_id)

    last: dict[uuid.UUID, CommunityMessage] = {}
    for community_id, message in await session.execute(
        select(CommunityTopic.community_id, CommunityMessage)
        .join(CommunityMessage, CommunityMessage.topic_id == CommunityTopic.id)
        .where(CommunityTopic.community_id.in_(ids))
        .distinct(CommunityTopic.community_id)
        .order_by(CommunityTopic.community_id, CommunityMessage.created_at.desc())
    ):
        last[community_id] = message
    people = await _people(session, {message.sender_id for message in last.values()})

    out: list[GroupChatOut] = []
    unread_all = await _unread_by_topic(session, user, [t for ids_ in threads.values() for t in ids_])
    for community, _ in rows:
        topic_ids = threads.get(community.id, [])
        unread = {t: unread_all[t] for t in topic_ids if t in unread_all}
        message = last.get(community.id)
        urls = {image.kind: image_url(community.slug, image.kind, image.id) for image in community.images}
        out.append(
            GroupChatOut(
                slug=community.slug,
                name=community.name,
                avatar_url=urls.get("avatar"),
                topics=len(topic_ids),
                last_message=message.body[:160] if message else None,
                last_author=people[message.sender_id].alias if message else None,
                last_message_at=message.created_at if message else None,
                unread=sum(unread.values()),
                unread_topic_id=max(unread, key=lambda topic_id: unread[topic_id]) if unread else None,
            )
        )
    out.sort(key=lambda chat: chat.last_message_at or datetime.min.replace(tzinfo=UTC), reverse=True)
    return out


async def unread_total(session: AsyncSession, user: User) -> int:
    """For the badge: unread messages in all the chats of one's communities."""
    return await session.scalar(select(func.count()).select_from(_unread_messages(user).subquery())) or 0
