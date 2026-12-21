"""A reader's own marks on a work: the like and the save. Both are private to the reader."""

from sqlalchemy import delete, exists, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFound
from app.modules.publications.models import Work, WorkLike, WorkSave
from app.modules.publications.repository import PublicationRepository
from app.modules.users.models import User

Mark = type[WorkLike] | type[WorkSave]


async def _public(session: AsyncSession, slug: str) -> Work:
    work = await PublicationRepository(session).by_slug(slug)
    if work is None:
        raise NotFound("Твір не знайдено.")
    return work


async def marks(session: AsyncSession, user: User, slug: str) -> tuple[bool, bool]:
    """Whether the reader liked and saved the work."""
    work = await _public(session, slug)
    liked, saved = [
        bool(await session.scalar(select(exists().where(mark.work_id == work.id, mark.user_id == user.id))))
        for mark in (WorkLike, WorkSave)
    ]
    return liked, saved


async def set_mark(session: AsyncSession, user: User, slug: str, mark: Mark, on: bool) -> None:
    """Puts or takes back a mark. Saying the same thing twice changes nothing."""
    work = await _public(session, slug)
    if on:
        await session.execute(insert(mark).values(work_id=work.id, user_id=user.id).on_conflict_do_nothing())
    else:
        await session.execute(delete(mark).where(mark.work_id == work.id, mark.user_id == user.id))
    await session.commit()
