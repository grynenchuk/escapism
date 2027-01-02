"""Posts and their replies, in the common feed and inside communities and events.

A reply belongs to the same community or event as the post it answers. Who may read is decided in
`visibility`; who may write, pin and remove is asked of the community or the event.
"""

import re
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

from sqlalchemy import ColumnElement, Select, delete, func, literal, or_, select, union_all
from sqlalchemy import update as sql_update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import MENTION, without_addresses
from app.modules.achievements.signals import touched
from app.modules.audit import service as audit
from app.modules.communities import service as communities
from app.modules.contests import summary as contest_summary
from app.modules.discipline import service as discipline
from app.modules.events import service as events
from app.modules.events.visibility import listed_event_ids
from app.modules.follows.models import Follow
from app.modules.media import service as media_service
from app.modules.media.models import MediaPurpose
from app.modules.media.schemas import MediaOut, VoiceIn, VoiceOut, media_url
from app.modules.publications import service as publications
from app.modules.publications import voices as work_voices
from app.modules.publications.models import Work
from app.modules.publications.schemas import AuthorOut, LikeOut, WorkCard
from app.modules.reactions import service as reactions
from app.modules.social.models import (
    PREMIUM_REACTIONS,
    Notification,
    NotificationKind,
    Post,
    PostKind,
    PostLike,
    PostMedia,
    PostMention,
    PostStatus,
    PostTag,
    ReactionKind,
)
from app.modules.social.notify import notify
from app.modules.social.schemas import (
    FeedPage,
    FriendTouch,
    PostCommunity,
    PostCreate,
    PostEvent,
    PostFriends,
    PostOut,
    PostUpdate,
    ThreadOut,
)
from app.modules.social.service import comment_counts
from app.modules.social.visibility import is_context_free, is_published, readable_posts, visible_posts
from app.modules.users.appearance import is_premium
from app.modules.users.models import Profile, User, UserStatus
from app.modules.wallet import rewards

# The common feed keeps posts short.
SHORT = 1000
# People shown in the list of reactions: the latest.
MOST_REACTORS = 200
TAG = re.compile(r"(?<![\w#])#(\w{1,50})")
MOST_TAGS = 10
# After every picture.
VOICE_POSITION = 100
# What gathers attention: an answer weighs more than a reaction, and both fade within days.
TRENDING_DAYS = 30
TRENDING_FADE = timedelta(days=3)
TRENDING_MOST = 25
REPLY_WEIGHT = 3.0
# Shown above an opened answer: what it answers, and what that answers.
MOST_ANCESTORS = 30
# How many friends a post names; the rest are counted.
NAMED_FRIENDS = 3

About = Literal["works", "topics"]


# Where a post lives


@dataclass(frozen=True)
class Place:
    """What one person may do in a community or an event."""

    community_id: uuid.UUID | None = None
    event_id: uuid.UUID | None = None
    can_post: bool = True
    can_announce: bool = False
    can_pin: bool = False
    can_moderate: bool = False
    # Communities only: nobody removes the words of their equal or better.
    rank: int = 0
    # Events only: the owner's words, which only the owner and administrators remove.
    protected: uuid.UUID | None = None
    closed: bool = False
    discussion: bool = True


EVERYWHERE = Place()


async def _in_community(session: AsyncSession, user: User, community_id: uuid.UUID) -> Place:
    rank, staff = await communities.standing(session, user.id, community_id)
    member = rank >= 0
    return Place(
        community_id=community_id,
        can_post=member,
        can_announce=staff,
        can_pin=staff,
        can_moderate=staff,
        rank=rank,
    )


async def _in_event(session: AsyncSession, user: User, event_id: uuid.UUID) -> Place:
    rights = await events.discussion_rights(session, user, event_id)
    return Place(
        event_id=event_id,
        can_post=rights.takes_part,
        can_announce=rights.announce,
        can_pin=rights.announce or rights.moderate,
        can_moderate=rights.moderate,
        closed=rights.closed,
        discussion=rights.discussion,
        protected=rights.protected,
    )


async def _place(
    session: AsyncSession, user: User, community_id: uuid.UUID | None, event_id: uuid.UUID | None
) -> Place:
    if community_id is not None:
        return await _in_community(session, user, community_id)
    if event_id is not None:
        return await _in_event(session, user, event_id)
    return EVERYWHERE


def _require_writing(place: Place, kind: str) -> None:
    if place.closed:
        raise Conflict("Подія в архіві: нових дописів тут немає.", "closed")
    if kind == PostKind.ANNOUNCEMENT:
        if not place.can_announce:
            raise Forbidden("Оголошення пишуть ті, хто керує.", "not_staff")
    elif not place.can_post:
        raise Forbidden("Писати тут можуть лише учасники.", "not_member")
    elif not place.discussion:
        raise Conflict("Обговорення цієї події вимкнене.", "discussion_off")


def _may_remove(post: Post, viewer: User, place: Place, author_rank: int) -> bool:
    if post.user_id == viewer.id:
        return True
    if not place.can_moderate or post.user_id == place.protected:
        return False
    return place.community_id is None or place.rank > author_rank


async def _author_rank(session: AsyncSession, post: Post) -> int:
    if post.community_id is None:
        return -1
    return (await communities.standing(session, post.user_id, post.community_id))[0]


# Reading


def _voice(post: Post) -> VoiceOut | None:
    for item in post.media:
        if item.seconds is not None:
            return VoiceOut(
                id=item.media_id,
                url=media_url(item.media_id),
                seconds=item.seconds,
                wave=item.wave or "",
                caption=item.caption or "",
            )
    return None


def _attachable(work: Work) -> bool:
    return work.published_at is not None and work.hidden_at is None


async def _hydrate(session: AsyncSession, posts: Sequence[Post], viewer: User | None) -> list[PostOut]:
    """Everything shown with many posts, in a fixed number of queries and one per place."""
    if not posts:
        return []
    ids = [post.id for post in posts]
    reaction_rows = await session.execute(
        select(PostLike.post_id, PostLike.kind, func.count())
        .where(PostLike.post_id.in_(ids))
        .group_by(PostLike.post_id, PostLike.kind)
    )
    reactions: dict[uuid.UUID, dict[str, int]] = {}
    for post_id, kind, count in reaction_rows.all():
        reactions.setdefault(post_id, {})[kind] = count
    reply_rows = await session.execute(
        select(Post.parent_id, func.count())
        .where(Post.parent_id.in_(ids), is_published())
        .group_by(Post.parent_id)
    )
    replies = {parent_id: count for parent_id, count in reply_rows.all()}
    mine: dict[uuid.UUID, str] = {}
    if viewer is not None:
        rows = await session.execute(
            select(PostLike.post_id, PostLike.kind).where(
                PostLike.post_id.in_(ids), PostLike.user_id == viewer.id
            )
        )
        mine = {post_id: kind for post_id, kind in rows.all()}
    parent_ids = {post.parent_id for post in posts if post.parent_id}
    parents: dict[uuid.UUID, Profile] = {}
    if parent_ids:
        parent_rows = await session.execute(
            select(Post.id, Profile)
            .join(Profile, Profile.user_id == Post.user_id)
            .where(Post.id.in_(parent_ids))
        )
        parents = {post_id: profile for post_id, profile in parent_rows.all()}
    tags: dict[uuid.UUID, list[str]] = {}
    for tag in await session.scalars(select(PostTag).where(PostTag.post_id.in_(ids)).order_by(PostTag.tag)):
        tags.setdefault(tag.post_id, []).append(tag.tag)
    mentions: dict[uuid.UUID, list[AuthorOut]] = {}
    mention_rows = await session.execute(
        select(PostMention.post_id, Profile)
        .join(Profile, Profile.user_id == PostMention.user_id)
        .join(User, User.id == PostMention.user_id)
        .where(PostMention.post_id.in_(ids), Profile.is_public.is_(True), User.status == UserStatus.ACTIVE)
        .order_by(Profile.slug)
    )
    for post_id, profile in mention_rows.all():
        mentions.setdefault(post_id, []).append(AuthorOut.of(profile))

    community_names = await communities.names(session, {p.community_id for p in posts if p.community_id})
    event_names = await events.names(session, {p.event_id for p in posts if p.event_id})
    outcomes = await contest_summary.by_ids(session, {p.contest_id for p in posts if p.contest_id})
    places: dict[tuple[uuid.UUID | None, uuid.UUID | None], Place] = {}
    ranks: dict[tuple[uuid.UUID, uuid.UUID], int] = {}

    out: list[PostOut] = []
    for post in posts:
        place, author_rank = EVERYWHERE, -1
        if viewer is not None and (post.community_id or post.event_id):
            where = (post.community_id, post.event_id)
            if where not in places:
                places[where] = await _place(session, viewer, *where)
            place = places[where]
            if place.can_moderate and post.community_id:
                who = (post.community_id, post.user_id)
                if who not in ranks:
                    ranks[who] = await _author_rank(session, post)
                author_rank = ranks[who]
        parent = parents.get(post.parent_id) if post.parent_id else None
        work = post.work if post.work is not None and _attachable(post.work) else None
        counted = reactions.get(post.id, {})
        community = community_names.get(post.community_id) if post.community_id else None
        event = event_names.get(post.event_id) if post.event_id else None
        published = post.published_at is not None and post.published_at <= datetime.now(UTC)
        status = PostStatus.PUBLISHED if post.status == PostStatus.SCHEDULED and published else post.status
        out.append(
            PostOut(
                id=post.id,
                kind=PostKind(post.kind),
                title=post.title,
                body=post.body,
                status=PostStatus(status),
                created_at=post.published_at or post.created_at,
                published_at=post.published_at,
                edited_at=post.edited_at,
                pinned=post.pinned_at is not None,
                author=AuthorOut.of(post.author),
                parent_id=post.parent_id,
                root_id=post.root_id,
                reply_to=AuthorOut.of(parent) if parent else None,
                community=PostCommunity(id=post.community_id, slug=community[0], name=community[1])
                if post.community_id and community
                else None,
                event=PostEvent(id=post.event_id, slug=event[0], title=event[1])
                if post.event_id and event
                else None,
                work=WorkCard.of(work) if work is not None else None,
                quote=post.quote,
                topic=post.topic,
                contest=outcomes.get(post.contest_id) if post.contest_id else None,
                link_url=post.link_url or None,
                media=[MediaOut.of(item.media) for item in post.media if item.seconds is None],
                voice=_voice(post),
                tags=tags.get(post.id, []),
                mentions=mentions.get(post.id, []),
                like_count=sum(counted.values()),
                reactions={ReactionKind(kind): count for kind, count in counted.items()},
                my_reaction=ReactionKind(mine[post.id]) if post.id in mine else None,
                reply_count=int(replies.get(post.id, 0)),
                liked=post.id in mine,
                mine=viewer is not None and post.user_id == viewer.id,
                can_delete=viewer is not None and _may_remove(post, viewer, place, author_rank),
                can_pin=place.can_pin and post.parent_id is None,
            )
        )
    return out


async def _rows(session: AsyncSession, query: Select[tuple[Post]]) -> list[Post]:
    return list((await session.scalars(query)).unique())


async def _page(
    session: AsyncSession,
    query: Select[tuple[Post]],
    viewer: User | None,
    before: datetime | None,
    limit: int,
    pinned: Sequence[Post] = (),
) -> FeedPage:
    if before is not None:
        query = query.where(Post.published_at < before)
    rows = await _rows(session, query.order_by(Post.published_at.desc()).limit(limit + 1))
    more = len(rows) > limit
    rows = rows[:limit]
    following = rows[-1].published_at if more else None
    return FeedPage(items=await _hydrate(session, [*pinned, *rows], viewer), next=following)


async def feed(
    session: AsyncSession, viewer: User, following_only: bool, before: datetime | None, limit: int
) -> FeedPage:
    """Top-level posts, newest first: everyone's, or only from people the viewer follows (and their own)."""
    query = visible_posts(viewer).where(Post.parent_id.is_(None), is_context_free())
    if following_only:
        followed = select(Follow.author_id).where(Follow.follower_id == viewer.id)
        query = query.where(or_(Post.user_id.in_(followed), Post.user_id == viewer.id))
    return await _page(session, query, viewer, before, limit)


def _threads(viewer: User | None, about: About | None) -> Select[tuple[Post]]:
    """Discussions of the common feed that start a thread: about a work or about a literary topic."""
    query = visible_posts(viewer).where(Post.parent_id.is_(None), is_context_free())
    if about == "works":
        return query.where(Post.work_id.is_not(None))
    if about == "topics":
        return query.where(Post.work_id.is_(None), Post.topic.is_not(None))
    return query.where(or_(Post.work_id.is_not(None), Post.topic.is_not(None)))


async def discussions(
    session: AsyncSession,
    viewer: User | None,
    before: datetime | None,
    limit: int,
    tag: str | None = None,
    about: About | None = None,
    q: str = "",
) -> FeedPage:
    """Every discussion that starts a thread, newest first, or those of them that match the text. With a
    tag, instead, everything the viewer may read that carries it, replies and places of their own included."""
    if tag:
        tagged = select(PostTag.post_id).where(PostTag.tag == tag.lower())
        return await _page(session, visible_posts(viewer).where(Post.id.in_(tagged)), viewer, before, limit)
    query = _threads(viewer, about)
    if words := q.strip():
        query = query.where(_mentions_words(words))
    return await _page(session, query, viewer, before, limit)


def _mentions_words(words: str) -> ColumnElement[bool]:
    """The topic, the text, the name of the work it is about, or who began it."""
    escaped = words.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    pattern = f"%{escaped}%"
    works = select(Work.id).where(
        Work.published_at.is_not(None), Work.hidden_at.is_(None), Work.title.ilike(pattern, escape="\\")
    )
    writers = select(Profile.user_id).where(Profile.alias.ilike(pattern, escape="\\"))
    return or_(
        Post.topic.ilike(pattern, escape="\\"),
        Post.body.ilike(pattern, escape="\\"),
        Post.work_id.in_(works),
        Post.user_id.in_(writers),
    )


async def own_discussions(
    session: AsyncSession, viewer: User, before: datetime | None, limit: int, about: About | None
) -> FeedPage:
    """Discussions the viewer began or answered. The latest word in each, anybody's, orders them, and
    `next` is its time."""
    joined = select(Post.root_id).where(Post.user_id == viewer.id, Post.root_id.is_not(None), is_published())
    answers = (
        select(Post.root_id.label("thread_id"), func.max(Post.published_at).label("at"))
        .where(Post.root_id.is_not(None), is_published())
        .group_by(Post.root_id)
        .subquery()
    )
    latest = func.greatest(Post.published_at, answers.c.at)
    query = (
        _threads(viewer, about)
        .outerjoin(answers, answers.c.thread_id == Post.id)
        .where(or_(Post.user_id == viewer.id, Post.id.in_(joined)))
        .add_columns(latest.label("at"))
    )
    if before is not None:
        query = query.where(latest < before)
    rows = (await session.execute(query.order_by(latest.desc()).limit(limit + 1))).unique().all()
    shown = rows[:limit]
    items = await _hydrate(session, [row[0] for row in shown], viewer)
    return FeedPage(items=items, next=shown[-1][1] if len(rows) > limit else None)


async def trending_discussions(session: AsyncSession, viewer: User | None, about: About | None) -> FeedPage:
    """Discussions gathering attention now. Each person counts once per thread and never on their own;
    what they did fades with time. Has no further pages."""
    now = datetime.now(UTC)
    since = now - timedelta(days=TRENDING_DAYS)
    likes = select(
        PostLike.post_id.label("thread_id"),
        PostLike.user_id.label("user_id"),
        PostLike.created_at.label("at"),
        literal(1.0).label("weight"),
    ).where(PostLike.created_at > since)
    replies = select(Post.root_id, Post.user_id, Post.published_at, literal(REPLY_WEIGHT)).where(
        Post.root_id.is_not(None), is_published(), Post.published_at > since
    )
    acts = union_all(likes, replies).subquery()
    age = func.extract("epoch", literal(now) - acts.c.at)
    worth = func.max(acts.c.weight * func.exp(-age / TRENDING_FADE.total_seconds()))
    people = (
        select(acts.c.thread_id, acts.c.user_id, worth.label("worth"))
        .group_by(acts.c.thread_id, acts.c.user_id)
        .subquery()
    )
    query = _threads(viewer, about)
    score = (
        select(func.sum(people.c.worth))
        .where(people.c.thread_id == Post.id, people.c.user_id != Post.user_id)
        .correlate(Post)
        .scalar_subquery()
    )
    scored = query.add_columns(score.label("score")).subquery()
    ranked = await session.execute(
        select(scored.c.id)
        .where(scored.c.score.is_not(None))
        .order_by(scored.c.score.desc(), scored.c.published_at.desc())
        .limit(TRENDING_MOST)
    )
    ids = [row.id for row in ranked]
    found = {post.id: post for post in await _rows(session, query.where(Post.id.in_(ids)))} if ids else {}
    return FeedPage(
        items=await _hydrate(session, [found[one] for one in ids if one in found], viewer), next=None
    )


async def friends_discussions(
    session: AsyncSession, viewer: User, before: datetime | None, limit: int, about: About | None
) -> FeedPage:
    """Only discussions that people the viewer follows began, answered or reacted to. The latest such
    act orders them, and `next` is its time. Names only people whose profiles are public."""
    friends = (
        select(Follow.author_id)
        .join(Profile, Profile.user_id == Follow.author_id)
        .join(User, User.id == Follow.author_id)
        .where(Follow.follower_id == viewer.id, Profile.is_public.is_(True), User.status == UserStatus.ACTIVE)
    )
    acts = union_all(
        select(
            Post.id.label("thread_id"),
            Post.user_id.label("user_id"),
            Post.published_at.label("at"),
            literal("began").label("action"),
        ).where(Post.user_id.in_(friends), Post.parent_id.is_(None), is_published()),
        select(Post.root_id, Post.user_id, Post.published_at, literal("replied")).where(
            Post.user_id.in_(friends), Post.root_id.is_not(None), is_published()
        ),
        select(PostLike.post_id, PostLike.user_id, PostLike.created_at, literal("liked")).where(
            PostLike.user_id.in_(friends)
        ),
    ).subquery()
    latest = select(acts.c.thread_id, func.max(acts.c.at).label("at")).group_by(acts.c.thread_id).subquery()
    query = _threads(viewer, about).join(latest, latest.c.thread_id == Post.id).add_columns(latest.c.at)
    if before is not None:
        query = query.where(latest.c.at < before)
    rows = (await session.execute(query.order_by(latest.c.at.desc()).limit(limit + 1))).unique().all()
    shown = rows[:limit]
    posts = [row[0] for row in shown]

    people: dict[uuid.UUID, dict[uuid.UUID, FriendTouch]] = {}
    writers = {post.id: post.user_id for post in posts}
    touches = await session.execute(
        select(acts.c.thread_id, acts.c.action, Profile)
        .join(Profile, Profile.user_id == acts.c.user_id)
        .where(acts.c.thread_id.in_(list(writers)), acts.c.action != "began")
        # An answer says more than a reaction, so it is what a person is named for.
        .order_by(acts.c.action.desc(), acts.c.at.desc())
    )
    for thread_id, action, profile in touches.all():
        if profile.user_id != writers[thread_id]:
            touch = FriendTouch(author=AuthorOut.of(profile), action=action)
            people.setdefault(thread_id, {}).setdefault(profile.user_id, touch)

    items = await _hydrate(session, posts, viewer)
    for item in items:
        if named := list(people.get(item.id, {}).values()):
            item.friends = PostFriends(people=named[:NAMED_FRIENDS], count=len(named))
    return FeedPage(items=items, next=shown[-1][1] if len(rows) > limit else None)


async def work_discussion(
    session: AsyncSession, slug: str, viewer: User | None, top: bool, before: datetime | None, limit: int
) -> FeedPage:
    """Comments on one work. "Top" orders by reactions and has no further pages."""
    work = await publications.public_work(session, slug)
    if work is None:
        raise NotFound("Опублікований твір не знайдено.")
    query = visible_posts(viewer).where(Post.work_id == work.id, Post.parent_id.is_(None), is_context_free())
    total = (await comment_counts(session, [work.id], viewer)).get(work.id, 0)
    if not top:
        page = await _page(session, query, viewer, before, limit)
        page.total = total
        return page
    likes = (
        select(func.count())
        .select_from(PostLike)
        .where(PostLike.post_id == Post.id)
        .correlate(Post)
        .scalar_subquery()
    )
    rows = await _rows(session, query.order_by(likes.desc(), Post.published_at.desc()).limit(50))
    return FeedPage(items=await _hydrate(session, rows, viewer), next=None, total=total)


async def author_posts(
    session: AsyncSession, slug: str, viewer: User | None, replies: bool, before: datetime | None, limit: int
) -> FeedPage:
    profile = await publications.author(session, slug)
    named = listed_event_ids(viewer.id if viewer else None)
    query = visible_posts(viewer).where(
        Post.user_id == profile.user_id, or_(Post.event_id.is_(None), Post.event_id.in_(named))
    )
    query = query.where(Post.parent_id.is_not(None) if replies else Post.parent_id.is_(None))
    return await _page(session, query, viewer, before, limit)


async def _context_page(
    session: AsyncSession,
    query: Select[tuple[Post]],
    viewer: User | None,
    before: datetime | None,
    limit: int,
) -> FeedPage:
    """The pinned posts head the first page; the rest follow by time."""
    query = query.where(Post.parent_id.is_(None))
    pinned: list[Post] = []
    if before is None:
        newest_pins = query.where(Post.pinned_at.is_not(None)).order_by(Post.pinned_at.desc()).limit(20)
        pinned = await _rows(session, newest_pins)
    return await _page(session, query.where(Post.pinned_at.is_(None)), viewer, before, limit, pinned)


async def community_posts(
    session: AsyncSession,
    slug: str,
    viewer: User | None,
    kind: PostKind | None,
    before: datetime | None,
    limit: int,
) -> FeedPage:
    community_id = await communities.readable(session, viewer, slug)
    query = visible_posts(viewer).where(Post.community_id == community_id)
    if kind:
        query = query.where(Post.kind == kind)
    return await _context_page(session, query, viewer, before, limit)


async def event_posts(
    session: AsyncSession,
    slug: str,
    viewer: User | None,
    kind: PostKind | None,
    before: datetime | None,
    limit: int,
) -> FeedPage:
    event = await events.visible(session, viewer, slug)
    query = visible_posts(viewer).where(Post.event_id == event.id)
    if kind:
        query = query.where(Post.kind == kind)
    return await _context_page(session, query, viewer, before, limit)


async def own_posts(
    session: AsyncSession, user: User, status: PostStatus, before: datetime | None, limit: int
) -> FeedPage:
    """The writer's drafts, what waits for its time, or what is out. Newest written first."""
    if status == PostStatus.PUBLISHED:
        chosen = is_published()
    elif status == PostStatus.SCHEDULED:
        chosen = (Post.status == PostStatus.SCHEDULED) & (Post.published_at > datetime.now(UTC))
    else:
        chosen = Post.status == status
    query = select(Post).where(Post.user_id == user.id, Post.parent_id.is_(None), chosen)
    if before is not None:
        query = query.where(Post.created_at < before)
    rows = await _rows(session, query.order_by(Post.created_at.desc()).limit(limit + 1))
    following = rows[limit - 1].created_at if len(rows) > limit else None
    return FeedPage(items=await _hydrate(session, rows[:limit], user), next=following)


async def _visible(session: AsyncSession, post_id: uuid.UUID, viewer: User | None) -> Post:
    """One post to read: published, or the viewer's own."""
    query = readable_posts(viewer).where(Post.id == post_id).execution_options(populate_existing=True)
    rows = await _rows(session, query)
    if not rows:
        raise NotFound("Допис не знайдено.")
    return rows[0]


async def _published(session: AsyncSession, post_id: uuid.UUID, viewer: User) -> Post:
    """One post to answer or react to."""
    rows = await _rows(session, visible_posts(viewer).where(Post.id == post_id))
    if not rows:
        raise NotFound("Допис не знайдено.")
    return rows[0]


async def promotable(session: AsyncSession, user: User, post_id: uuid.UUID) -> bool:
    """A post of one's own that starts a thread and that anyone may read."""
    query = visible_posts(None).where(Post.id == post_id, Post.user_id == user.id, Post.parent_id.is_(None))
    return bool(await _rows(session, query))


async def public_by_ids(
    session: AsyncSession, ids: Sequence[uuid.UUID], viewer: User | None
) -> list[PostOut]:
    """Those of these posts that anyone may read now, in the order asked for."""
    if not ids:
        return []
    found = {post.id: post for post in await _rows(session, visible_posts(None).where(Post.id.in_(ids)))}
    return await _hydrate(session, [found[one] for one in ids if one in found], viewer)


async def _ancestors(session: AsyncSession, post: Post, viewer: User | None) -> list[Post]:
    """What the post answers, from the top down, up to the first thing the viewer may not read."""
    if post.parent_id is None:
        return []
    above = (
        select(Post.id, Post.parent_id, literal(1).label("depth"))
        .where(Post.id == post.parent_id)
        .cte("above", recursive=True)
    )
    above = above.union_all(
        select(Post.id, Post.parent_id, above.c.depth + 1)
        .join(above, Post.id == above.c.parent_id)
        .where(above.c.depth < MOST_ANCESTORS)
    )
    found = {
        row.id: row
        for row in await _rows(session, visible_posts(viewer).where(Post.id.in_(select(above.c.id))))
    }
    chain: list[Post] = []
    cursor = found.get(post.parent_id)
    while cursor is not None:
        chain.append(cursor)
        cursor = found.get(cursor.parent_id) if cursor.parent_id else None
    return chain[::-1]


async def thread(session: AsyncSession, post_id: uuid.UUID, viewer: User | None) -> ThreadOut:
    post = await _visible(session, post_id, viewer)
    ancestors = await _ancestors(session, post, viewer)
    replies = await _rows(
        session,
        visible_posts(viewer).where(Post.parent_id == post.id).order_by(Post.published_at).limit(200),
    )
    hydrated = await _hydrate(session, [*ancestors, post, *replies], viewer)
    return ThreadOut(
        ancestors=hydrated[: len(ancestors)],
        post=hydrated[len(ancestors)],
        replies=hydrated[len(ancestors) + 1 :],
    )


# Writing


async def _one(session: AsyncSession, user: User, post_id: uuid.UUID) -> PostOut:
    return (await _hydrate(session, [await _visible(session, post_id, user)], user))[0]


def _check_text(
    body: str, *, title: str | None, context_free: bool, media: Sequence[uuid.UUID], link: str
) -> None:
    if not body and not media and not link:
        raise Invalid("Коментар не може бути порожнім.", "empty")
    if context_free and len(without_addresses(body)) > SHORT:
        message = f"Тут допис може мати до {SHORT} знаків."
        raise Invalid(message, "too_long", {"body": message})


def _schedule(post: Post, status: str, publish_at: datetime | None) -> None:
    now = datetime.now(UTC)
    if status == PostStatus.SCHEDULED:
        if publish_at is None or publish_at <= now:
            message = "Вибери час у майбутньому."
            raise Invalid(message, "bad_time", {"publish_at": message})
        post.published_at = publish_at
    else:
        post.published_at = now if status == PostStatus.PUBLISHED else None
    post.status = status


async def _set_voice(session: AsyncSession, post: Post, voice: VoiceIn | None) -> None:
    await session.execute(
        delete(PostMedia).where(PostMedia.post_id == post.id, PostMedia.seconds.is_not(None))
    )
    if voice is not None:
        session.add(
            PostMedia(
                post_id=post.id,
                media_id=voice.media_id,
                position=VOICE_POSITION,
                seconds=voice.seconds,
                wave=voice.wave,
                caption=voice.caption.strip() or None,
            )
        )
        await session.flush()


async def _index(session: AsyncSession, post: Post, media: Sequence[uuid.UUID] | None) -> None:
    """Keeps the pictures, the tags and the mentions of a post in step with it."""
    if media is not None:
        await session.execute(
            delete(PostMedia).where(PostMedia.post_id == post.id, PostMedia.seconds.is_(None))
        )
        for position, media_id in enumerate(media):
            session.add(PostMedia(post_id=post.id, media_id=media_id, position=position))
    text = without_addresses(f"{post.title or ''} {post.body}", keep_people=True)
    await session.execute(delete(PostTag).where(PostTag.post_id == post.id))
    for tag in sorted({tag.lower() for tag in TAG.findall(text)})[:MOST_TAGS]:
        session.add(PostTag(post_id=post.id, tag=tag))
    await session.execute(delete(PostMention).where(PostMention.post_id == post.id))
    if names := {name.lower() for name in MENTION.findall(text)}:
        found = await session.scalars(
            select(Profile.user_id)
            .join(User, User.id == Profile.user_id)
            .where(Profile.slug.in_(names), Profile.is_public.is_(True), User.status == UserStatus.ACTIVE)
            .limit(MOST_TAGS)
        )
        for user_id in found:
            session.add(PostMention(post_id=post.id, user_id=user_id))
    await session.flush()


async def _announce_reply(session: AsyncSession, post: Post, parent: Post) -> None:
    await notify(
        session,
        [parent.user_id],
        post.user_id,
        NotificationKind.REPLY,
        group=f"reply:{parent.id}",
        post_id=post.id,
    )


async def _tell_work_author(session: AsyncSession, post: Post) -> None:
    """The author of a work hears of a comment that begins a conversation under it, when it is out. An
    answer further down is told to the one it answers."""
    if post.work_id is None or post.parent_id is not None or post.community_id or post.event_id:
        return
    author_id = await session.scalar(select(Work.author_id).where(Work.id == post.work_id))
    if author_id is not None:
        await _tell(session, post, NotificationKind.WORK_COMMENT, f"work-comment:{post.id}", {author_id})


async def _tell_mentioned(session: AsyncSession, post: Post) -> None:
    """Keeps mention notifications in step with the post. Whoever already hears of the post itself, as the
    one answered or as the author of the work, is not told again."""
    mentioned = set(await session.scalars(select(PostMention.user_id).where(PostMention.post_id == post.id)))
    told = await session.scalars(
        select(Notification.user_id).where(
            Notification.post_id == post.id,
            Notification.kind.in_([NotificationKind.REPLY, NotificationKind.WORK_COMMENT]),
        )
    )
    await _tell(session, post, NotificationKind.MENTION, f"mention:{post.id}", mentioned - set(told))


async def _tell(
    session: AsyncSession, post: Post, kind: NotificationKind, group: str, people: set[uuid.UUID]
) -> None:
    """These people, and nobody else, have one notification of this kind about the post. A draft tells
    nobody, and a scheduled post tells when it comes out."""
    ours = (Notification.post_id == post.id, Notification.kind == kind)
    if post.published_at is None:
        people = set()
    await session.execute(delete(Notification).where(*ours, Notification.user_id.not_in(people)))
    if post.published_at is None:
        return
    now = datetime.now(UTC)
    when = max(post.published_at, now)
    # Those still waiting follow a changed schedule.
    await session.execute(
        sql_update(Notification).where(*ours, Notification.created_at > now).values(created_at=when)
    )
    told = set(await session.scalars(select(Notification.user_id).where(*ours)))
    await notify(session, people - told, post.user_id, kind, group=group, post_id=post.id, at=when)


async def create(session: AsyncSession, user: User, body: PostCreate) -> PostOut:
    await discipline.ensure_may_write(session, user)
    text = body.body
    topic = (body.topic or "").strip() or None
    quote = (body.quote or "").strip() or None
    title = (body.title or "").strip() or None
    status = body.status
    parent: Post | None = None
    community_id = event_id = None
    if body.parent_id:
        parent = await _published(session, body.parent_id, user)
        if body.community or body.event or status != "published" or title:
            raise Invalid("Відповідь іде туди ж, куди й допис, і одразу.", "bad_reply")
        if body.kind != PostKind.POST:
            raise Invalid("Відповідь не буває оголошенням.", "bad_reply")
        community_id, event_id = parent.community_id, parent.event_id
    elif body.community and body.event:
        raise Invalid("Допис належить або спільноті, або події.", "two_places")
    elif body.community:
        community_id = await communities.readable(session, user, body.community)
    elif body.event:
        event_id = (await events.visible(session, user, body.event)).id
    place = await _place(session, user, community_id, event_id)
    context_free = community_id is None and event_id is None
    if body.kind == PostKind.ANNOUNCEMENT and context_free:
        raise Invalid("Оголошення бувають лише в спільнотах і подіях.", "no_place")
    _require_writing(place, body.kind)
    voice = [body.voice.media_id] if body.voice else []
    files = [*body.media_ids, *voice]
    _check_text(text, title=title, context_free=context_free, media=files, link=body.link_url or "")
    # In the common feed a conversation starts from literature: a work, or a named literary topic.
    if parent is None and context_free and not body.work_slug and not topic:
        raise Invalid("Обговорення має стосуватися твору або літературної теми.", "no_subject")
    work_id = parent.work_id if parent else None
    if body.work_slug:
        work = await publications.public_work(session, body.work_slug)
        if work is None:
            raise NotFound("Опублікований твір не знайдено.")
        work_id = work.id
    await media_service.require_own(session, user, body.media_ids)
    await media_service.require_own(session, user, voice, kind="audio/")
    post = Post(
        id=uuid.uuid4(),
        user_id=user.id,
        kind=body.kind,
        title=title,
        body=text,
        link_url=body.link_url or "",
        community_id=community_id,
        event_id=event_id,
        parent_id=parent.id if parent else None,
        root_id=(parent.root_id or parent.id) if parent else None,
        work_id=work_id,
        quote=quote,
        topic=topic if parent is None else None,
        created_at=datetime.now(UTC),
    )
    _schedule(post, status, body.publish_at)
    session.add(post)
    await session.flush()
    await _index(session, post, body.media_ids)
    await _set_voice(session, post, body.voice)
    if parent is not None:
        await _announce_reply(session, post, parent)
    await _tell_work_author(session, post)
    await _tell_mentioned(session, post)
    if post.status == PostStatus.PUBLISHED and len(text) >= rewards.COMMENT_MIN_LENGTH:
        await rewards.award(session, user.id, "comment", str(post.id))
    # A comment may earn something for its writer and for the author of the work; it does not wait for it.
    people = {user.id} if post.status == PostStatus.PUBLISHED else set()
    if post.work is not None:
        people.add(post.work.author_id)
    await touched(session, *people)
    await session.commit()
    return await _one(session, user, post.id)


async def tell_outcome(
    session: AsyncSession,
    user: User,
    *,
    community_id: uuid.UUID,
    contest_id: uuid.UUID,
    title: str,
    words: str,
) -> Post:
    """The post of a contest's outcome. The caller has checked who may tell it, and commits."""
    place = await _in_community(session, user, community_id)
    kind = PostKind.ANNOUNCEMENT if place.can_announce else PostKind.POST
    _require_writing(place, kind)
    post = Post(
        id=uuid.uuid4(),
        user_id=user.id,
        kind=kind,
        title=title,
        body=words,
        community_id=community_id,
        contest_id=contest_id,
        created_at=datetime.now(UTC),
    )
    _schedule(post, "published", None)
    session.add(post)
    await session.flush()
    await _index(session, post, [])
    await _tell_mentioned(session, post)
    return post


async def update(session: AsyncSession, user: User, post_id: uuid.UUID, body: PostUpdate) -> PostOut:
    """The writer changes a post. One that is out stays out; a draft can be published or scheduled."""
    post = await _visible(session, post_id, user)
    if post.user_id != user.id:
        raise Forbidden("Змінювати можна лише власні дописи.")
    await discipline.ensure_may_write(session, user)
    now = datetime.now(UTC)
    out = post.published_at is not None and post.published_at <= now
    if body.status is not None and out and body.status != "published":
        raise Conflict("Опублікований допис не повертають у чернетки.", "published")
    if post.status == PostStatus.HIDDEN and (body.status is not None or body.publish_at is not None):
        raise Forbidden("Допис приховала адміністрація.", "hidden")
    place = await _place(session, user, post.community_id, post.event_id)
    _require_writing(place, post.kind)
    sent = body.model_fields_set
    if "title" in sent and post.parent_id is None:
        post.title = (body.title or "").strip() or None
    if body.body is not None:
        post.body = body.body
    if "link_url" in sent:
        post.link_url = body.link_url or ""
    media = body.media_ids
    if media is not None:
        await media_service.require_own(session, user, media)
    if body.voice is not None:
        await media_service.require_own(session, user, [body.voice.media_id], kind="audio/")
    context_free = post.community_id is None and post.event_id is None
    kept = [item for item in post.media if item.seconds is None]
    files = [item.media_id for item in kept] if media is None else list(media)
    voiced = body.voice is not None if "voice" in sent else len(kept) < len(post.media)
    # A contest's outcome speaks for itself: the writer's own words may be left out.
    if post.contest_id is None:
        _check_text(
            post.body,
            title=post.title,
            context_free=context_free,
            media=files,
            link=post.link_url or ("voice" if voiced else ""),
        )
    if out:
        post.edited_at = now
    elif body.status is not None or body.publish_at is not None:
        publish_at = body.publish_at or post.published_at
        _schedule(post, body.status or post.status, publish_at)
    await _index(session, post, media)
    if "voice" in sent:
        await _set_voice(session, post, body.voice)
    if not out:
        await _tell_work_author(session, post)
    await _tell_mentioned(session, post)
    if not out and post.status == PostStatus.PUBLISHED:
        await touched(session, post.user_id)
    await session.commit()
    session.expire(post, ["media"])
    return await _one(session, user, post_id)


async def remove(session: AsyncSession, user: User, post_id: uuid.UUID) -> None:
    """By the writer, or by those who keep order where it was written."""
    post = await _visible(session, post_id, user)
    place = await _place(session, user, post.community_id, post.event_id)
    if not _may_remove(post, user, place, await _author_rank(session, post)):
        raise Forbidden("Видаляти можна лише власні дописи.")
    if post.user_id != user.id:
        audit.record(session, user, "post.remove", "post", post.id, post.body[:100])
    await session.delete(post)
    await session.commit()


async def pin(session: AsyncSession, user: User, post_id: uuid.UUID, pinned: bool) -> None:
    post = await _published(session, post_id, user)
    place = await _place(session, user, post.community_id, post.event_id)
    if not place.can_pin:
        raise Forbidden("Закріплюють ті, хто керує.", "not_staff")
    if post.parent_id is not None:
        raise Conflict("Закріпити можна лише допис, а не відповідь.", "reply")
    post.pinned_at = (post.pinned_at or datetime.now(UTC)) if pinned else None
    await session.commit()


# Reactions


async def react(session: AsyncSession, user: User, post_id: uuid.UUID, kind: ReactionKind | None) -> None:
    """One reaction per person. Without a kind it is a like that leaves an earlier reaction be."""
    post = await _published(session, post_id, user)
    if kind in PREMIUM_REACTIONS and not is_premium(user.profile.premium_until):
        raise Forbidden("Ця реакція відкривається з Преміумом.", "premium_required")
    await reactions.require(session, user, kind)
    result = await session.execute(
        insert(PostLike)
        .values(post_id=post.id, user_id=user.id, kind=kind or ReactionKind.LIKE)
        .on_conflict_do_nothing(index_elements=["post_id", "user_id"])
        .returning(PostLike.post_id)
    )
    if result.first() is not None:
        await notify(
            session, [post.user_id], user.id, NotificationKind.LIKE, group=f"like:{post.id}", post_id=post.id
        )
        if post.user_id != user.id:
            await rewards.award(session, post.user_id, "like_received", f"{post.id}:{user.id}")
            await touched(session, user.id)
    elif kind is not None:
        own = await session.get(PostLike, (post.id, user.id))
        if own is not None:
            own.kind = kind
    await session.commit()


async def reactors(session: AsyncSession, user: User, post_id: uuid.UUID) -> list[LikeOut]:
    """Who reacted to the post and how, the latest first. Only its author may ask."""
    post = await _published(session, post_id, user)
    if post.user_id != user.id:
        raise Forbidden("Хто вподобав допис, бачить лише його автор.", "not_author")
    rows = await session.execute(
        select(Profile, PostLike.kind, PostLike.created_at)
        .join(PostLike, PostLike.user_id == Profile.user_id)
        .where(PostLike.post_id == post.id)
        .order_by(PostLike.created_at.desc())
        .limit(MOST_REACTORS)
    )
    return [LikeOut(person=AuthorOut.of(profile), kind=kind, created_at=at) for profile, kind, at in rows]


async def unreact(session: AsyncSession, user: User, post_id: uuid.UUID) -> None:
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


# Pictures


async def _shows(session: AsyncSession, viewer: User | None, media_id: uuid.UUID) -> bool:
    shown = visible_posts(viewer).join(PostMedia, PostMedia.post_id == Post.id)
    query = shown.where(PostMedia.media_id == media_id).with_only_columns(Post.id).limit(1)
    if await session.scalar(query) is not None:
        return True
    return await work_voices.is_public(session, media_id)


media_service.register_reader(MediaPurpose.POST, _shows)


async def project_post_count(session: AsyncSession, author_id: uuid.UUID) -> int:
    """Published posts in communities and events: taking part in a shared project."""
    found = await session.scalar(
        select(func.count())
        .select_from(Post)
        .where(
            Post.user_id == author_id,
            Post.status == PostStatus.PUBLISHED,
            or_(Post.community_id.is_not(None), Post.event_id.is_not(None)),
        )
    )
    return found or 0


async def review_counts(session: AsyncSession, user_id: uuid.UUID) -> tuple[int, int]:
    """Works of others this person wrote something of substance about, and those whose lines they quoted.
    Works are counted, not posts, so many remarks under one work are one."""
    works = func.count(func.distinct(Post.work_id))
    row = (
        await session.execute(
            select(works, works.filter(Post.quote.is_not(None)))
            .join(Work, Work.id == Post.work_id)
            .where(
                Post.user_id == user_id,
                Post.parent_id.is_(None),
                Work.author_id != user_id,
                is_published(),
                func.char_length(Post.body) >= rewards.COMMENT_MIN_LENGTH,
            )
        )
    ).one()
    return int(row[0]), int(row[1])
