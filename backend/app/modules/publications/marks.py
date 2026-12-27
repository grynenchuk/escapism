"""A reader's own marks on a work: the like, the save and the repost.

Who liked or saved a work is private to the reader; others see only how many likes there are. A repost is
public: the work appears on the page of the person who shared it.
"""

import uuid
from collections.abc import Mapping, Sequence

from sqlalchemy import delete, exists, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Invalid, NotFound
from app.modules.achievements.signals import touched
from app.modules.publications.models import Work, WorkLike, WorkRepost, WorkSave, WorkStatus
from app.modules.publications.repository import PublicationRepository
from app.modules.publications.schemas import AuthorWorkCard, WorkCard, WorkMarks
from app.modules.users.models import User

Mark = type[WorkLike] | type[WorkSave] | type[WorkRepost]


async def _public(session: AsyncSession, slug: str) -> Work:
    work = await PublicationRepository(session).by_slug(slug)
    if work is None:
        raise NotFound("Твір не знайдено.")
    return work


async def marks(session: AsyncSession, user: User, slug: str) -> WorkMarks:
    """Whether the reader liked, saved and shared the work."""
    work = await _public(session, slug)
    liked, saved, reposted = [
        bool(await session.scalar(select(exists().where(mark.work_id == work.id, mark.user_id == user.id))))
        for mark in (WorkLike, WorkSave, WorkRepost)
    ]
    return WorkMarks(liked=liked, saved=saved, reposted=reposted)


async def likes(session: AsyncSession, work_id: uuid.UUID, viewer: User | None) -> tuple[int, bool]:
    """How many like the work, and whether the viewer is one of them."""
    counts = await _counts(session, WorkLike, [work_id])
    return counts.get(work_id, 0), work_id in await _marked(session, WorkLike, [work_id], viewer)


async def set_mark(session: AsyncSession, user: User, slug: str, mark: Mark, on: bool) -> None:
    """Puts or takes back a mark. Saying the same thing twice changes nothing."""
    work = await _public(session, slug)
    if on and mark is WorkRepost and work.author_id == user.id:
        raise Invalid("Це твій твір: він уже на твоїй сторінці.", "own_work")
    if on:
        added = await session.execute(
            insert(mark)
            .values(work_id=work.id, user_id=user.id)
            .on_conflict_do_nothing()
            .returning(mark.work_id)
        )
        added_new = added.first() is not None
        counted = {WorkRepost: user.id, WorkLike: work.author_id}.get(mark)
        if added_new and counted and not (mark is WorkLike and counted == user.id):
            # Imported here: the honours count reposts and likes, so they import this module.
            from app.modules.achievements import service as honours

            await honours.refresh(session, counted)
        if added_new and mark is not WorkRepost and work.author_id != user.id:
            await touched(session, user.id)
    else:
        await session.execute(delete(mark).where(mark.work_id == work.id, mark.user_id == user.id))
    await session.commit()


async def repost_count(session: AsyncSession, user_id: uuid.UUID) -> int:
    return (
        await session.scalar(
            select(func.count()).select_from(WorkRepost).where(WorkRepost.user_id == user_id)
        )
        or 0
    )


async def likes_received(session: AsyncSession, user_id: uuid.UUID) -> int:
    """Likes of others on this author's published works."""
    return (
        await session.scalar(
            select(func.count())
            .select_from(WorkLike)
            .join(Work, Work.id == WorkLike.work_id)
            .where(
                Work.author_id == user_id, Work.status == WorkStatus.PUBLISHED, WorkLike.user_id != user_id
            )
        )
        or 0
    )


async def _counts(session: AsyncSession, mark: Mark, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
    rows = await session.execute(
        select(mark.work_id, func.count()).where(mark.work_id.in_(ids)).group_by(mark.work_id)
    )
    return {work_id: count for work_id, count in rows.all()}


async def _marked(
    session: AsyncSession, mark: Mark, ids: Sequence[uuid.UUID], viewer: User | None
) -> set[uuid.UUID]:
    if viewer is None:
        return set()
    return set(
        await session.scalars(select(mark.work_id).where(mark.work_id.in_(ids), mark.user_id == viewer.id))
    )


async def cards(
    session: AsyncSession,
    works: Sequence[Work],
    viewer: User | None,
    category_counts: Mapping[str, int] | None = None,
) -> list[AuthorWorkCard]:
    """Works with what readers made of them, in a fixed number of queries."""
    if not works:
        return []
    from app.modules.social.service import comment_counts

    ids = [work.id for work in works]
    likes = await _counts(session, WorkLike, ids)
    reposts = await _counts(session, WorkRepost, ids)
    comments = await comment_counts(session, ids, viewer)
    liked = await _marked(session, WorkLike, ids, viewer)
    saved = await _marked(session, WorkSave, ids, viewer)
    reposted = await _marked(session, WorkRepost, ids, viewer)
    return [
        AuthorWorkCard(
            **WorkCard.of(work, (category_counts or {}).get(work.category_id or "", 0)).model_dump(),
            like_count=likes.get(work.id, 0),
            comment_count=comments.get(work.id, 0),
            repost_count=reposts.get(work.id, 0),
            liked=work.id in liked,
            saved=work.id in saved,
            reposted=work.id in reposted,
        )
        for work in works
    ]
