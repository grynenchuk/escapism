"""A reader's own marks on a work: the like, the save and the repost.

Who liked a work is told to its author alone; others see only how many likes there are. A save is known to
the reader and, by a notification, to the author. A repost is public: the work appears on the page of the
person who shared it.
"""

import uuid
from collections.abc import Mapping, Sequence

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Forbidden, Invalid, NotFound
from app.modules.achievements.signals import touched
from app.modules.analytics import tracking
from app.modules.publications.models import TinderLike, Work, WorkLike, WorkRepost, WorkSave, WorkStatus
from app.modules.publications.repository import PublicationRepository
from app.modules.publications.schemas import (
    AuthorOut,
    AuthorWorkCard,
    LikeOut,
    TinderOut,
    WorkCard,
    WorkMarks,
)
from app.modules.users.models import Profile, User

Mark = type[WorkLike] | type[WorkSave] | type[WorkRepost]


# People shown in the list of likes: the latest.
MOST_LIKERS = 200


async def _public(session: AsyncSession, slug: str) -> Work:
    work = await PublicationRepository(session).by_slug(slug)
    if work is None:
        raise NotFound("Твір не знайдено.")
    return work


async def marks(session: AsyncSession, user: User, slug: str) -> WorkMarks:
    """Whether the reader liked, saved and shared the work. Asked for on every page of a work, so it is one
    query that does not read the text."""
    row = await PublicationRepository(session).marked_by(slug, user.id, (WorkLike, WorkSave, WorkRepost))
    if row is None:
        raise NotFound("Твір не знайдено.")
    liked, saved, reposted = row
    return WorkMarks(liked=liked, saved=saved, reposted=reposted)


async def likes(session: AsyncSession, work_id: uuid.UUID, viewer: User | None) -> tuple[int, bool]:
    """How many like the work, and whether the viewer is one of them."""
    counts = await _counts(session, WorkLike, [work_id])
    return counts.get(work_id, 0), work_id in await _marked(session, WorkLike, [work_id], viewer)


async def likers(session: AsyncSession, user: User, slug: str) -> list[LikeOut]:
    """Who liked the work, the latest first. Only its author may ask."""
    work = await _public(session, slug)
    if work.author_id != user.id:
        raise Forbidden("Хто вподобав твір, бачить лише його автор.", "not_author")
    rows = await session.execute(
        select(Profile, WorkLike.created_at)
        .join(WorkLike, WorkLike.user_id == Profile.user_id)
        .where(WorkLike.work_id == work.id)
        .order_by(WorkLike.created_at.desc())
        .limit(MOST_LIKERS)
    )
    return [LikeOut(person=AuthorOut.of(profile), kind="like", created_at=at) for profile, at in rows]


async def _tell(session: AsyncSession, work: Work, user: User, mark: Mark, on: bool) -> None:
    """The author hears of a mark; one taken back does not leave its notification behind."""
    # Imported here: the social module shows works, so it imports this package.
    from app.modules.social.models import Notification, NotificationKind
    from app.modules.social.notify import notify

    kind = {
        WorkLike: NotificationKind.LIKE,
        WorkSave: NotificationKind.SAVE,
        WorkRepost: NotificationKind.REPOST,
    }[mark]
    group = f"work-{kind}:{work.id}"
    if on:
        await notify(
            session,
            [work.author_id],
            user.id,
            kind,
            group=group,
            subject=work.title,
            link=f"/works/{work.slug}",
        )
    else:
        await session.execute(
            delete(Notification).where(
                Notification.user_id == work.author_id,
                Notification.actor_id == user.id,
                Notification.group_key == group,
            )
        )


async def _count_view(
    session: AsyncSession, work_id: uuid.UUID, mark: Mark, visitor: tracking.Visitor
) -> None:
    """A mark says that the person saw the work, even if no view of theirs was counted."""
    repository = PublicationRepository(session)
    if await tracking.record_implied_view(session, work_id, visitor):
        await repository.count_view(work_id)
    if mark is WorkLike:
        # Counts raised to the number of likes once do not say whose views they hold.
        await repository.raise_views_to_likes(work_id)


async def set_mark(
    session: AsyncSession, user: User, slug: str, mark: Mark, on: bool, visitor: tracking.Visitor
) -> None:
    """Puts or takes back a mark. Saying the same thing twice changes nothing."""
    _, _, people = await _set_mark(session, user, slug, mark, on, visitor)
    await touched(session, *people)
    await session.commit()


async def tinder(session: AsyncSession, user: User, rewarded: bool = False) -> TinderOut:
    # Imported here, as below: the wallet counts likes.
    from app.modules.wallet import rewards

    liked = await session.scalar(
        select(func.count()).select_from(TinderLike).where(TinderLike.user_id == user.id)
    )
    return TinderOut(
        progress=(liked or 0) % rewards.TINDER_GOAL,
        goal=rewards.TINDER_GOAL,
        amount=rewards.RULES["tinder"].amount,
        rewarded=rewarded,
    )


async def tinder_like(session: AsyncSession, user: User, slug: str, visitor: tracking.Visitor) -> TinderOut:
    """A like from the Literary Tinder: the work's ordinary like, which also counts towards a reward. Only a
    like that is new, of someone else's work, counts, and each work once."""
    from app.modules.wallet import rewards

    work, added_new, people = await _set_mark(session, user, slug, WorkLike, True, visitor)
    paid = 0
    if added_new and work.author_id != user.id:
        paid = await rewards.count_tinder_like(session, user.id, work.id)
    await touched(session, *people)
    await session.commit()
    return await tinder(session, user, paid > 0)


async def _set_mark(
    session: AsyncSession, user: User, slug: str, mark: Mark, on: bool, visitor: tracking.Visitor
) -> tuple[Work, bool, set[uuid.UUID]]:
    """The work, whether the mark is new, and whose honours it counts for. The caller passes those people to
    `touched` and commits: counting them here would make every like wait for it, and hold the author's
    wallet meanwhile."""
    people: set[uuid.UUID] = set()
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
        if added_new and work.author_id != user.id:
            people = {user.id, work.author_id} if mark is WorkLike else {user.id}
        if added_new:
            await _tell(session, work, user, mark, True)
            await _count_view(session, work.id, mark, visitor)
    else:
        await session.execute(delete(mark).where(mark.work_id == work.id, mark.user_id == user.id))
        added_new = False
        await _tell(session, work, user, mark, False)
    return work, added_new, people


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
