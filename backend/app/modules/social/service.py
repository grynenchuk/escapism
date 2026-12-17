"""Posts, likes, notifications and private conversations: rules and the queries behind them."""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import Select, delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlalchemy.sql.elements import ColumnElement

from app.core.errors import Forbidden, Invalid, NotFound
from app.modules.follows.models import Follow
from app.modules.publications import service as publications
from app.modules.publications.schemas import AuthorOut, WorkCard
from app.modules.social.models import (
    Conversation,
    ConversationMember,
    Message,
    Notification,
    NotificationKind,
    Post,
    PostLike,
)
from app.modules.social.schemas import (
    ConversationOut,
    CountsOut,
    FeedPage,
    MessageOut,
    NotificationOut,
    PostOut,
    ThreadOut,
)
from app.modules.users.models import Profile, User, UserStatus
from app.modules.wallet import rewards

# ---------------------------------------------------------------- posts


def _visible_posts(viewer: User | None) -> Select[tuple[Post]]:
    """Posts of active accounts with public profiles; people always see their own."""
    author = aliased(Profile)
    owner = aliased(User)
    shown: ColumnElement[bool] = author.is_public.is_(True)
    if viewer is not None:
        shown = or_(shown, Post.user_id == viewer.id)
    return (
        select(Post)
        .join(author, author.user_id == Post.user_id)
        .join(owner, owner.id == Post.user_id)
        .where(owner.status == UserStatus.ACTIVE, shown)
    )


async def _hydrate(session: AsyncSession, posts: Sequence[Post], viewer: User | None) -> list[PostOut]:
    """Counts, the viewer's likes and "replying to" for many posts in three queries."""
    if not posts:
        return []
    ids = [post.id for post in posts]
    like_rows = await session.execute(
        select(PostLike.post_id, func.count()).where(PostLike.post_id.in_(ids)).group_by(PostLike.post_id)
    )
    likes = {post_id: count for post_id, count in like_rows.all()}
    reply_rows = await session.execute(
        select(Post.parent_id, func.count()).where(Post.parent_id.in_(ids)).group_by(Post.parent_id)
    )
    replies = {parent_id: count for parent_id, count in reply_rows.all() if parent_id is not None}
    liked: set[uuid.UUID] = set()
    if viewer is not None:
        liked = set(
            await session.scalars(
                select(PostLike.post_id).where(PostLike.post_id.in_(ids), PostLike.user_id == viewer.id)
            )
        )
    parent_ids = {post.parent_id for post in posts if post.parent_id}
    parents: dict[uuid.UUID, Profile] = {}
    if parent_ids:
        rows = await session.execute(
            select(Post.id, Profile)
            .join(Profile, Profile.user_id == Post.user_id)
            .where(Post.id.in_(parent_ids))
        )
        parents = {post_id: profile for post_id, profile in rows.all()}

    out: list[PostOut] = []
    for post in posts:
        parent = parents.get(post.parent_id) if post.parent_id else None
        work = post.work if post.work is not None and post.work.published_at is not None else None
        out.append(
            PostOut(
                id=post.id,
                body=post.body,
                created_at=post.created_at,
                author=AuthorOut.of(post.author),
                parent_id=post.parent_id,
                root_id=post.root_id,
                reply_to=AuthorOut.of(parent) if parent else None,
                work=WorkCard.of(work) if work is not None else None,
                quote=post.quote,
                topic=post.topic,
                like_count=int(likes.get(post.id, 0)),
                reply_count=int(replies.get(post.id, 0)),
                liked=post.id in liked,
                mine=viewer is not None and post.user_id == viewer.id,
            )
        )
    return out


async def _page(
    session: AsyncSession,
    query: Select[tuple[Post]],
    viewer: User | None,
    before: datetime | None,
    limit: int,
) -> FeedPage:
    if before is not None:
        query = query.where(Post.created_at < before)
    rows = list((await session.scalars(query.order_by(Post.created_at.desc()).limit(limit + 1))).unique())
    more = len(rows) > limit
    rows = rows[:limit]
    return FeedPage(items=await _hydrate(session, rows, viewer), next=rows[-1].created_at if more else None)


async def feed(
    session: AsyncSession, viewer: User, following_only: bool, before: datetime | None, limit: int
) -> FeedPage:
    """Top-level posts, newest first: everyone's, or only from people the viewer follows (and their own)."""
    query = _visible_posts(viewer).where(Post.parent_id.is_(None))
    if following_only:
        followed = select(Follow.author_id).where(Follow.follower_id == viewer.id)
        query = query.where(or_(Post.user_id.in_(followed), Post.user_id == viewer.id))
    return await _page(session, query, viewer, before, limit)


async def discussions(
    session: AsyncSession, viewer: User | None, before: datetime | None, limit: int
) -> FeedPage:
    """Every discussion that starts a thread: about a work or about a literary topic."""
    query = _visible_posts(viewer).where(
        Post.parent_id.is_(None), or_(Post.work_id.is_not(None), Post.topic.is_not(None))
    )
    return await _page(session, query, viewer, before, limit)


async def work_discussion(
    session: AsyncSession, slug: str, viewer: User | None, top: bool, before: datetime | None, limit: int
) -> FeedPage:
    """Comments on one work. "Top" orders by likes and has no further pages."""
    work = await publications.public_work(session, slug)
    if work is None:
        raise NotFound("Опублікований твір не знайдено.")
    query = _visible_posts(viewer).where(Post.work_id == work.id, Post.parent_id.is_(None))
    if not top:
        return await _page(session, query, viewer, before, limit)
    likes = (
        select(func.count())
        .select_from(PostLike)
        .where(PostLike.post_id == Post.id)
        .correlate(Post)
        .scalar_subquery()
    )
    rows = list(
        (await session.scalars(query.order_by(likes.desc(), Post.created_at.desc()).limit(50))).unique()
    )
    return FeedPage(items=await _hydrate(session, rows, viewer), next=None)


async def author_posts(
    session: AsyncSession, slug: str, viewer: User | None, replies: bool, before: datetime | None, limit: int
) -> FeedPage:
    profile = await publications.author(session, slug)
    query = _visible_posts(viewer).where(Post.user_id == profile.user_id)
    query = query.where(Post.parent_id.is_not(None) if replies else Post.parent_id.is_(None))
    return await _page(session, query, viewer, before, limit)


async def _visible(session: AsyncSession, post_id: uuid.UUID, viewer: User | None) -> Post:
    post = (await session.scalars(_visible_posts(viewer).where(Post.id == post_id))).first()
    if post is None:
        raise NotFound("Допис не знайдено.")
    return post


async def thread(session: AsyncSession, post_id: uuid.UUID, viewer: User | None) -> ThreadOut:
    post = await _visible(session, post_id, viewer)
    ancestors: list[Post] = []
    cursor = post
    while cursor.parent_id is not None and len(ancestors) < 30:
        parent = (await session.scalars(_visible_posts(viewer).where(Post.id == cursor.parent_id))).first()
        if parent is None:
            break
        ancestors.insert(0, parent)
        cursor = parent
    replies = list(
        (
            await session.scalars(
                _visible_posts(viewer).where(Post.parent_id == post.id).order_by(Post.created_at).limit(200)
            )
        ).unique()
    )
    hydrated = await _hydrate(session, [*ancestors, post, *replies], viewer)
    return ThreadOut(
        ancestors=hydrated[: len(ancestors)],
        post=hydrated[len(ancestors)],
        replies=hydrated[len(ancestors) + 1 :],
    )


async def _notify(
    session: AsyncSession,
    user_id: uuid.UUID,
    actor_id: uuid.UUID,
    kind: NotificationKind,
    post_id: uuid.UUID | None,
) -> None:
    if user_id == actor_id:
        return
    session.add(Notification(user_id=user_id, actor_id=actor_id, kind=kind, post_id=post_id))


async def create(
    session: AsyncSession,
    user: User,
    body: str,
    parent_id: uuid.UUID | None,
    work_slug: str | None,
    quote: str | None = None,
    topic: str | None = None,
) -> PostOut:
    text = body.strip()
    if not text:
        raise Invalid("Коментар не може бути порожнім.", "empty")
    topic = (topic or "").strip() or None
    quote = (quote or "").strip() or None
    parent = await _visible(session, parent_id, user) if parent_id else None
    # A conversation starts from literature: a work, or a named literary topic. Replies follow their thread.
    if parent is None and not work_slug and not topic:
        raise Invalid("Обговорення має стосуватися твору або літературної теми.", "no_subject")
    work_id = parent.work_id if parent else None
    if work_slug:
        work = await publications.public_work(session, work_slug)
        if work is None:
            raise NotFound("Опублікований твір не знайдено.")
        work_id = work.id
    post = Post(
        user_id=user.id,
        body=text,
        parent_id=parent.id if parent else None,
        root_id=(parent.root_id or parent.id) if parent else None,
        work_id=work_id,
        quote=quote,
        topic=topic if parent is None else None,
        created_at=datetime.now(UTC),
    )
    session.add(post)
    await session.flush()
    if parent is not None:
        await _notify(session, parent.user_id, user.id, NotificationKind.REPLY, post.id)
    if len(text) >= rewards.COMMENT_MIN_LENGTH:
        await rewards.award(session, user.id, "comment", str(post.id))
    await session.commit()
    saved = await _visible(session, post.id, user)
    return (await _hydrate(session, [saved], user))[0]


async def remove(session: AsyncSession, user: User, post_id: uuid.UUID) -> None:
    post = (await session.scalars(select(Post).where(Post.id == post_id))).first()
    if post is None:
        raise NotFound("Допис не знайдено.")
    if post.user_id != user.id:
        raise Forbidden("Видаляти можна лише власні дописи.")
    await session.delete(post)
    await session.commit()


async def like(session: AsyncSession, user: User, post_id: uuid.UUID) -> None:
    post = await _visible(session, post_id, user)
    result = await session.execute(
        insert(PostLike)
        .values(post_id=post.id, user_id=user.id)
        .on_conflict_do_nothing(index_elements=["post_id", "user_id"])
        .returning(PostLike.post_id)
    )
    if result.first() is not None:
        await _notify(session, post.user_id, user.id, NotificationKind.LIKE, post.id)
        if post.user_id != user.id:
            await rewards.award(session, post.user_id, "like_received", f"{post.id}:{user.id}")
    await session.commit()


async def unlike(session: AsyncSession, user: User, post_id: uuid.UUID) -> None:
    await session.execute(delete(PostLike).where(PostLike.post_id == post_id, PostLike.user_id == user.id))
    # A like taken back does not leave its notification behind.
    await session.execute(
        delete(Notification).where(
            Notification.actor_id == user.id,
            Notification.post_id == post_id,
            Notification.kind == NotificationKind.LIKE,
        )
    )
    await session.commit()


async def profile_stats(session: AsyncSession, user_id: uuid.UUID) -> tuple[int, int]:
    """How many posts (without replies) the person has, and how many people they follow."""
    posts = await session.scalar(
        select(func.count()).select_from(Post).where(Post.user_id == user_id, Post.parent_id.is_(None))
    )
    following = await session.scalar(
        select(func.count()).select_from(Follow).where(Follow.follower_id == user_id)
    )
    return posts or 0, following or 0


# ---------------------------------------------------------------- notifications


async def notify_follow(session: AsyncSession, author_id: uuid.UUID, follower_id: uuid.UUID) -> None:
    """Called by the follows module for a new follow; the caller commits."""
    await _notify(session, author_id, follower_id, NotificationKind.FOLLOW, None)
    # Keyed by the follower: following again after unfollowing pays nothing.
    await rewards.award(session, author_id, "follower", str(follower_id))


async def notifications(session: AsyncSession, user: User, limit: int) -> list[NotificationOut]:
    owner = aliased(User)
    rows = (
        await session.scalars(
            select(Notification)
            .join(owner, owner.id == Notification.actor_id)
            .where(Notification.user_id == user.id, owner.status == UserStatus.ACTIVE)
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
        .where(Notification.user_id == user.id, Notification.read_at.is_(None))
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
