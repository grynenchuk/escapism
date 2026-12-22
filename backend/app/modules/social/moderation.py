"""Posts and replies as the administration sees them.

Only what is written in the open: the common feed, public communities and open events. What is said in a
private community or a closed event stays with those inside and their own moderators; private messages are
not here at all.
"""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.modules.audit import service as audit
from app.modules.social.models import NotificationKind, Post, PostStatus
from app.modules.social.notify import notify
from app.modules.social.visibility import public_places
from app.modules.users.models import Profile, User
from app.modules.users.permissions import Permission, permissions_of, require

# Drafts are nobody's business; removed rows are gone for good.
MODERATED = (PostStatus.PUBLISHED, PostStatus.SCHEDULED, PostStatus.HIDDEN)


async def listing(
    session: AsyncSession,
    actor: User,
    *,
    q: str,
    kind: str | None,
    hidden: bool | None,
    user_id: uuid.UUID | None,
    work_id: uuid.UUID | None,
    limit: int,
    offset: int,
) -> tuple[Sequence[Post], int]:
    require(permissions_of(actor), Permission.COMMENT_MODERATE)
    query = select(Post).where(
        Post.status.in_(MODERATED), Post.published_at <= datetime.now(UTC), public_places()
    )
    if q:
        query = query.where(
            or_(
                Post.body.icontains(q, autoescape=True),
                Post.author.has(Profile.alias.icontains(q, autoescape=True)),
            )
        )
    if kind:
        query = query.where(Post.parent_id.is_(None) if kind == "post" else Post.parent_id.is_not(None))
    if hidden is not None:
        is_hidden = Post.status == PostStatus.HIDDEN
        query = query.where(is_hidden if hidden else ~is_hidden)
    if user_id:
        query = query.where(Post.user_id == user_id)
    if work_id:
        query = query.where(Post.work_id == work_id)
    total = await session.scalar(select(func.count()).select_from(query.subquery())) or 0
    found = await session.scalars(
        query.order_by(Post.published_at.desc(), Post.id).limit(limit).offset(offset)
    )
    return found.unique().all(), total


async def _post(session: AsyncSession, actor: User, post_id: uuid.UUID) -> Post:
    require(permissions_of(actor), Permission.COMMENT_MODERATE)
    query = select(Post).where(Post.id == post_id, Post.status.in_(MODERATED), public_places())
    post: Post | None = (await session.scalars(query)).unique().one_or_none()
    if post is None:
        raise NotFound("Допис не знайдено.")
    return post


async def _tell_author(session: AsyncSession, post: Post, reason: str | None) -> None:
    hidden = reason is not None
    await notify(
        session,
        [post.user_id],
        None,
        NotificationKind.MODERATION if hidden else NotificationKind.MODERATION_LIFTED,
        group=f"moderation:post:{post.id}",
        subject="твій допис приховано" if hidden else "твій допис знову видно",
        note=reason or "",
        link="/discussions" if hidden else f"/posts/{post.id}",
    )


async def hide(session: AsyncSession, actor: User, post_id: uuid.UUID, reason: str) -> None:
    post = await _post(session, actor, post_id)
    if post.status == PostStatus.HIDDEN:
        raise Conflict("Допис уже приховано.", "already_hidden")
    post.status = PostStatus.HIDDEN
    audit.record(session, actor, "post.hide", "post", post.id, post.body[:100], reason=reason)
    await _tell_author(session, post, reason)
    await session.commit()


async def restore(session: AsyncSession, actor: User, post_id: uuid.UUID) -> None:
    post = await _post(session, actor, post_id)
    if post.status != PostStatus.HIDDEN:
        raise Conflict("Допис не приховано.", "not_hidden")
    ahead = post.published_at is not None and post.published_at > datetime.now(UTC)
    post.status = PostStatus.SCHEDULED if ahead else PostStatus.PUBLISHED
    audit.record(session, actor, "post.restore", "post", post.id, post.body[:100])
    await _tell_author(session, post, None)
    await session.commit()
