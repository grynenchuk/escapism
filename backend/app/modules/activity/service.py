"""What a person has done lately: their likes, shelf, reposts, reactions, comments and follows.

Nothing is recorded for it: it is read from the marks themselves, so what was taken back is not listed, and
what the person may no longer read is not shown.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import Select, or_, select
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


@dataclass(frozen=True)
class Asked:
    """Which part of the history is wanted."""

    kind: ActivityKind | None = None
    after: datetime | None = None  # from this moment on
    before: datetime | None = None  # earlier than this one
    limit: int = 30

    def wants(self, kind: ActivityKind) -> bool:
        return self.kind in (None, kind)

    def latest(self, query: Select[Any], at: Any) -> Select[Any]:
        if self.after is not None:
            query = query.where(at >= self.after)
        if self.before is not None:
            query = query.where(at < self.before)
        return query.order_by(at.desc()).limit(self.limit)


def _words(post: Post) -> str:
    return (post.title or post.body)[:MOST_WORDS]


async def recent(session: AsyncSession, user: User, asked: Asked) -> list[ActivityOut]:
    """Newest first. For the next page, pass the `created_at` of the last one as `before`."""
    found: list[ActivityOut] = []

    marks: tuple[tuple[ActivityKind, type[WorkLike] | type[WorkSave] | type[WorkRepost]], ...] = (
        ("like", WorkLike),
        ("save", WorkSave),
        ("repost", WorkRepost),
    )
    for kind, mark in marks:
        if not asked.wants(kind):
            continue
        works = (
            select(Work.title, Work.slug, mark.created_at)
            .join(mark, mark.work_id == Work.id)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(mark.user_id == user.id, public_work_filter())
        )
        for title, slug, at in await session.execute(asked.latest(works, mark.created_at)):
            found.append(ActivityOut(kind=kind, created_at=at, title=title, text="", link=f"/works/{slug}"))

    readable = visible_posts(user).with_only_columns(Post.id)
    if asked.wants("reaction"):
        reactions = (
            select(Post, PostLike.created_at)
            .join(PostLike, PostLike.post_id == Post.id)
            .where(PostLike.user_id == user.id, Post.id.in_(readable))
        )
        for post, at in (await session.execute(asked.latest(reactions, PostLike.created_at))).unique():
            found.append(
                ActivityOut(
                    kind="reaction", created_at=at, title=_words(post), text="", link=f"/posts/{post.id}"
                )
            )

    if asked.wants("comment"):
        parent = aliased(Post)
        # A comment under a work starts a thread there; an answer has something above it.
        said = or_(Post.parent_id.is_not(None), Post.work_id.is_not(None))
        comments = select(Post).where(Post.user_id == user.id, said, Post.id.in_(readable))
        rows = (await session.scalars(asked.latest(comments, Post.published_at))).unique().all()
        # A comment under a work stands by the work's name, any other by the words it answers.
        names = await session.execute(
            select(Post.id, Work.title, parent)
            .outerjoin(parent, parent.id == Post.parent_id)
            .outerjoin(Work, Work.id == Post.work_id)
            .where(
                Post.id.in_([row.id for row in rows]), or_(Post.parent_id.is_(None), parent.id.in_(readable))
            )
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

    if asked.wants("follow"):
        follows = (
            select(Profile.alias, Profile.slug, Follow.created_at)
            .join(Follow, Follow.author_id == Profile.user_id)
            .join(User, User.id == Profile.user_id)
            .where(
                Follow.follower_id == user.id, Profile.is_public.is_(True), User.status == UserStatus.ACTIVE
            )
        )
        for alias, slug, at in await session.execute(asked.latest(follows, Follow.created_at)):
            found.append(
                ActivityOut(kind="follow", created_at=at, title=alias, text="", link=f"/authors/{slug}")
            )

    found.sort(key=lambda item: item.created_at, reverse=True)
    return found[: asked.limit]
