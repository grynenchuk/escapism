"""What a person has done lately: their likes, shelf, reposts, reactions, comments and follows.

Nothing is recorded for it: it is read from the marks themselves, so what was taken back is not listed, and
what the person may no longer read is not shown.
"""

from datetime import datetime
from typing import Any

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.modules.activity.schemas import ActivityKind, ActivityOut
from app.modules.follows.models import Follow
from app.modules.publications.models import Work, WorkLike, WorkRepost, WorkSave
from app.modules.publications.visibility import public_work_filter
from app.modules.social.models import Post, PostLike
from app.modules.social.visibility import visible_posts
from app.modules.users.models import Profile, User, UserStatus

# How much of a post or a comment stands for it.
MOST_WORDS = 300


def _latest(query: Select[Any], at: Any, before: datetime | None, limit: int) -> Select[Any]:
    if before is not None:
        query = query.where(at < before)
    return query.order_by(at.desc()).limit(limit)


def _words(post: Post) -> str:
    return (post.title or post.body)[:MOST_WORDS]


async def recent(
    session: AsyncSession, user: User, *, before: datetime | None, limit: int
) -> list[ActivityOut]:
    """Newest first. For the next page, pass the `created_at` of the last one as `before`."""
    found: list[ActivityOut] = []

    marks: tuple[tuple[ActivityKind, type[WorkLike] | type[WorkSave] | type[WorkRepost]], ...] = (
        ("like", WorkLike),
        ("save", WorkSave),
        ("repost", WorkRepost),
    )
    for kind, mark in marks:
        works = (
            select(Work.title, Work.slug, mark.created_at)
            .join(mark, mark.work_id == Work.id)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(mark.user_id == user.id, public_work_filter())
        )
        for title, slug, at in await session.execute(_latest(works, mark.created_at, before, limit)):
            found.append(ActivityOut(kind=kind, created_at=at, title=title, text="", link=f"/works/{slug}"))

    readable = visible_posts(user).with_only_columns(Post.id)
    reactions = (
        select(Post, PostLike.created_at)
        .join(PostLike, PostLike.post_id == Post.id)
        .where(PostLike.user_id == user.id, Post.id.in_(readable))
    )
    for post, at in (await session.execute(_latest(reactions, PostLike.created_at, before, limit))).unique():
        found.append(
            ActivityOut(kind="reaction", created_at=at, title=_words(post), text="", link=f"/posts/{post.id}")
        )

    parent = aliased(Post)
    comments = select(Post).where(Post.user_id == user.id, Post.parent_id.is_not(None), Post.id.in_(readable))
    rows = (await session.scalars(_latest(comments, Post.published_at, before, limit))).unique().all()
    # A comment under a work stands by the work's name, any other by the words it answers.
    names = await session.execute(
        select(Post.id, Work.title, parent)
        .join(parent, parent.id == Post.parent_id)
        .outerjoin(Work, Work.id == Post.work_id)
        .where(Post.id.in_([row.id for row in rows]), parent.id.in_(readable))
    )
    about = {post_id: work or _words(answered) for post_id, work, answered in names.unique()}
    for row in rows:
        assert row.published_at is not None  # only published posts are readable
        found.append(
            ActivityOut(
                kind="comment",
                created_at=row.published_at,
                title=about.get(row.id, ""),
                text=row.body[:MOST_WORDS],
                link=f"/posts/{row.id}",
            )
        )

    follows = (
        select(Profile.alias, Profile.slug, Follow.created_at)
        .join(Follow, Follow.author_id == Profile.user_id)
        .join(User, User.id == Profile.user_id)
        .where(Follow.follower_id == user.id, Profile.is_public.is_(True), User.status == UserStatus.ACTIVE)
    )
    for alias, slug, at in await session.execute(_latest(follows, Follow.created_at, before, limit)):
        found.append(ActivityOut(kind="follow", created_at=at, title=alias, text="", link=f"/authors/{slug}"))

    found.sort(key=lambda item: item.created_at, reverse=True)
    return found[:limit]
