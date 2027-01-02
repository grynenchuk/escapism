"""Reading notifications: gathered by what they are about, and only what the reader may still open."""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import Subquery, and_, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased, defaultload
from sqlalchemy.sql.elements import ColumnElement

from app.modules.communities.models import Community
from app.modules.communities.visibility import invited_or_member_ids, public_community_ids
from app.modules.contests.models import (
    Contest,
    ContestJudge,
    ContestScope,
    ContestStatus,
    JudgeStatus,
)
from app.modules.duels.models import Duel
from app.modules.events.models import Event
from app.modules.events.visibility import open_event_ids
from app.modules.publications.models import Work
from app.modules.publications.schemas import AuthorOut
from app.modules.social.models import (
    Notification,
    NotificationCategory,
    NotificationChannel,
    NotificationFrequency,
    NotificationKind,
    NotificationPreference,
    Post,
)
from app.modules.social.schemas import (
    NotificationKindCount,
    NotificationOut,
    NotificationPreferenceOut,
    NotificationPreferences,
    NotificationTarget,
)
from app.modules.social.visibility import visible_posts
from app.modules.users.models import Profile, User, UserStatus

# The faces shown beside a gathered notification.
SHOWN_ACTORS = 3


def _visible(user: User) -> ColumnElement[bool]:
    """What this person may be shown now. Whoever has lost the way to a post, a community or an event
    must not learn of it from here."""
    posts = visible_posts(user).with_only_columns(Post.id)
    asked = select(ContestJudge.contest_id).where(
        ContestJudge.user_id == user.id,
        ContestJudge.status.in_([JudgeStatus.INVITED, JudgeStatus.ACCEPTED]),
    )
    # A judge is asked while the contest is still a draft.
    open_contest = and_(
        Contest.status != ContestStatus.DRAFT,
        or_(
            Contest.scope != ContestScope.COMMUNITY,
            Contest.community_id.in_(public_community_ids()),
            Contest.community_id.in_(invited_or_member_ids(user.id)),
        ),
    )
    contests = select(Contest.id).where(or_(Contest.id.in_(asked), open_contest))
    active = select(User.id).where(User.status == UserStatus.ACTIVE)
    return and_(
        Notification.user_id == user.id,
        # One about a scheduled post waits for it.
        Notification.created_at <= datetime.now(UTC),
        or_(Notification.actor_id.is_(None), Notification.actor_id.in_(active)),
        or_(Notification.post_id.is_(None), Notification.post_id.in_(posts)),
        or_(
            Notification.community_id.is_(None),
            Notification.community_id.in_(invited_or_member_ids(user.id)),
        ),
        or_(Notification.event_id.is_(None), Notification.event_id.in_(open_event_ids(user.id))),
        or_(Notification.contest_id.is_(None), Notification.contest_id.in_(contests)),
    )


def _gathered(user: User, unread_only: bool = False) -> Subquery:
    """Every notification with its `place` in its entry: the first is the one shown. What is new and what
    was read are gathered apart."""
    unread = Notification.read_at.is_(None)
    group = (Notification.group_key, unread)
    ranked = select(
        Notification.id,
        Notification.kind,
        Notification.created_at,
        func.row_number()
        .over(partition_by=group, order_by=(Notification.created_at.desc(), Notification.id))
        .label("place"),
    ).where(_visible(user))
    if unread_only:
        ranked = ranked.where(unread)
    return ranked.subquery()


async def kind_counts(session: AsyncSession, user: User) -> list[NotificationKindCount]:
    """How many entries of each kind the whole list has, read and new."""
    newest = _gathered(user)
    rows = await session.execute(
        select(newest.c.kind, func.count())
        .where(newest.c.place == 1)
        .group_by(newest.c.kind)
        .order_by(newest.c.kind)
    )
    return [NotificationKindCount(kind=NotificationKind(kind), count=count) for kind, count in rows]


async def notifications(
    session: AsyncSession,
    user: User,
    *,
    before: datetime | None,
    unread_only: bool,
    limit: int,
    kind: NotificationKind | None = None,
) -> list[NotificationOut]:
    """Newest first. For the next page, pass the `created_at` of the last one as `before`."""
    newest = _gathered(user, unread_only)
    query = select(newest.c.id).where(newest.c.place == 1)
    if kind is not None:
        query = query.where(newest.c.kind == kind)
    if before is not None:
        query = query.where(newest.c.created_at < before)
    ids = list(await session.scalars(query.order_by(newest.c.created_at.desc(), newest.c.id).limit(limit)))
    if not ids:
        return []
    found = await session.scalars(
        select(Notification)
        .where(Notification.id.in_(ids))
        # Only the name of the work is told, not its whole text.
        .options(defaultload(Notification.post).defaultload(Post.work).defer(Work.body))
    )
    by_id = {row.id: row for row in found.unique()}
    heads = [by_id[item] for item in ids]
    actors = await _actors(session, user, [row.group_key for row in heads])
    communities = await _named(session, Community.id, Community.slug, Community.name, heads, "community_id")
    events = await _named(session, Event.id, Event.slug, Event.title, heads, "event_id")
    contests = await _named(session, Contest.id, Contest.slug, Contest.title, heads, "contest_id")
    duels = await _named(session, Duel.id, Duel.id, Duel.theme, heads, "duel_id")

    out = []
    for row in heads:
        people, count = actors.get((row.group_key, row.read_at is None), ([], 0))
        post = row.post
        work = post.work if post and post.work and post.work.published_at else None
        if row.link:
            target = NotificationTarget(type="page", id=None, slug=None, title=row.subject or None)
        elif row.community_id:
            slug, title = communities[row.community_id]
            target = NotificationTarget(type="community", id=row.community_id, slug=slug, title=title)
        elif row.event_id:
            slug, title = events[row.event_id]
            target = NotificationTarget(type="event", id=row.event_id, slug=slug, title=title)
        elif row.contest_id:
            slug, title = contests[row.contest_id]
            target = NotificationTarget(type="contest", id=row.contest_id, slug=slug, title=title)
        elif row.duel_id:
            _, title = duels[row.duel_id]
            target = NotificationTarget(type="duel", id=row.duel_id, slug=None, title=title)
        elif row.post_id:
            target = NotificationTarget(type="post", id=row.post_id, slug=None, title=None)
        else:
            actor = row.actor
            target = NotificationTarget(
                type="profile",
                id=None,
                slug=actor.slug if actor else None,
                title=actor.alias if actor else None,
            )
        out.append(
            NotificationOut(
                id=row.id,
                kind=NotificationKind(row.kind),
                actor=AuthorOut.of(row.actor) if row.actor else None,
                subject=row.subject,
                note=row.note,
                link=_link(row),
                created_at=row.created_at,
                read=row.read_at is not None,
                post_id=row.post_id,
                # Long enough to be cut again once the marks and addresses are taken out.
                snippet=post.body[:600] if post else None,
                work_slug=work.slug if work else None,
                work_title=work.title if work else None,
                group_key=row.group_key,
                actors=people,
                count=count,
                target=target,
            )
        )
    return out


def _link(row: Notification) -> str | None:
    """A notification about an achievement leads to that very one, about an award to the awards. Its
    group names what it is about, so this holds for those sent before."""
    if row.link == "/achievements":
        _, about, achievement = row.group_key.partition(":achievement:")
        if about:
            return f"{row.link}?item={achievement}"
        if ":award:" in row.group_key:
            return f"{row.link}?tab=awards"
    return row.link or None


async def _actors(
    session: AsyncSession, user: User, groups: Sequence[str]
) -> dict[tuple[str, bool], tuple[list[AuthorOut], int]]:
    """For each group: the latest few people and how many there are in all."""
    unread = Notification.read_at.is_(None)
    latest = (
        select(
            Notification.group_key,
            unread.label("unread"),
            Notification.actor_id,
            func.max(Notification.created_at).label("at"),
        )
        .where(_visible(user), Notification.group_key.in_(groups), Notification.actor_id.is_not(None))
        .group_by(Notification.group_key, unread, Notification.actor_id)
        .subquery()
    )
    rows = await session.execute(
        select(latest.c.group_key, latest.c.unread, latest.c.actor_id).order_by(latest.c.at.desc())
    )
    people: dict[tuple[str, bool], list[uuid.UUID]] = {}
    for key, fresh, actor_id in rows:
        people.setdefault((key, fresh), []).append(actor_id)
    shown = {actor for ids in people.values() for actor in ids[:SHOWN_ACTORS]}
    profiles = await session.scalars(select(Profile).where(Profile.user_id.in_(shown)))
    faces = {profile.user_id: AuthorOut.of(profile) for profile in profiles}
    return {key: ([faces[actor] for actor in ids[:SHOWN_ACTORS]], len(ids)) for key, ids in people.items()}


async def _named(
    session: AsyncSession,
    key: object,
    slug: object,
    title: object,
    rows: Sequence[Notification],
    column: str,
) -> dict[uuid.UUID, tuple[str, str]]:
    ids = {value for row in rows if (value := getattr(row, column)) is not None}
    if not ids:
        return {}
    found = await session.execute(select(key, slug, title).where(key.in_(ids)))  # type: ignore[call-overload, attr-defined]
    return {item: (address, name) for item, address, name in found}


async def unread_count(session: AsyncSession, user: User) -> int:
    """As many as the list shows as new."""
    count = select(func.count(Notification.group_key.distinct())).where(
        _visible(user), Notification.read_at.is_(None)
    )
    return await session.scalar(count) or 0


async def mark_read(session: AsyncSession, user: User, ids: list[uuid.UUID] | None) -> None:
    """Marks the given notifications and all gathered with them, or everything when no ids are given. What
    came into the same entry after the given one was not seen yet, and stays new."""
    statement = update(Notification).where(
        Notification.user_id == user.id,
        Notification.read_at.is_(None),
        Notification.created_at <= datetime.now(UTC),
    )
    if ids is not None:
        chosen = aliased(Notification)
        seen = select(chosen.id).where(
            chosen.user_id == user.id,
            chosen.id.in_(ids),
            chosen.group_key == Notification.group_key,
            chosen.created_at >= Notification.created_at,
        )
        statement = statement.where(seen.exists())
    await session.execute(statement.values(read_at=func.now()))
    await session.commit()


# Preferences


async def preferences(session: AsyncSession, user: User) -> NotificationPreferences:
    rows = await session.scalars(
        select(NotificationPreference).where(
            NotificationPreference.user_id == user.id,
            NotificationPreference.channel == NotificationChannel.IN_APP,
        )
    )
    chosen = {row.category: row.frequency for row in rows}
    return NotificationPreferences(
        preferences=[
            NotificationPreferenceOut(
                category=category,
                channel="in_app",
                frequency="off" if chosen.get(category) == NotificationFrequency.OFF else "instant",
            )
            for category in NotificationCategory
        ]
    )


async def set_preferences(
    session: AsyncSession, user: User, body: NotificationPreferences
) -> NotificationPreferences:
    """Changes the ones that are named; the rest stay."""
    for item in body.preferences:
        statement = insert(NotificationPreference).values(
            user_id=user.id, category=item.category, channel=item.channel, frequency=item.frequency
        )
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=["user_id", "category", "channel"], set_={"frequency": item.frequency}
            )
        )
    await session.commit()
    return await preferences(session, user)
