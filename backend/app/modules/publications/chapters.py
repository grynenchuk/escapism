"""The chapters of a book. Each is a draft until it is published; both can be edited.

Books are often published in parts, so the author keeps adding chapters after the book is public.
"""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.core.text import count_words, first_line
from app.modules.publications.models import UNTITLED, Chapter, ChapterStatus, Work, WorkFormat
from app.modules.publications.publishing import require_may_publish
from app.modules.publications.repository import PublicationRepository
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require, standing_of

MAX_CHAPTERS = 300


async def _book(repository: PublicationRepository, user: User, work_id: uuid.UUID) -> Work:
    """The author's own book, locked so that two requests cannot give chapters the same position."""
    require(permissions_of(user), Permission.WORK_CREATE)
    work = await repository.draft_for(work_id, user.id)
    if work is None or work.format != WorkFormat.BOOK:
        raise NotFound("Книжку не знайдено.")
    return work


def _find(chapters: list[Chapter], chapter_id: uuid.UUID) -> Chapter:
    for chapter in chapters:
        if chapter.id == chapter_id:
            return chapter
    raise NotFound("Розділ не знайдено.")


def recount(work: Work, chapters: list[Chapter]) -> None:
    """A book is as long as its own text plus the chapters readers can open."""
    work.word_count = count_words(work.body) + sum(
        chapter.word_count for chapter in chapters if chapter.status == ChapterStatus.PUBLISHED
    )


def name_by_text(work: Work, chapters: list[Chapter]) -> None:
    """An unnamed work goes by its first line; a book without text of its own, by that of its chapters."""
    if work.unnamed:
        texts = (work.body, *(chapter.body for chapter in chapters))
        work.title = next(filter(None, map(first_line, texts)), UNTITLED)


async def _count(session: AsyncSession, work_id: uuid.UUID) -> None:
    # Imported here: the honours read works, so they import the publications.
    from app.modules.achievements import service as honours

    await honours.work_changed(session, work_id)


async def listing(session: AsyncSession, user: User, work_id: uuid.UUID) -> list[Chapter]:
    repository = PublicationRepository(session)
    work = await _book(repository, user, work_id)
    return await repository.chapters_of(work.id)


async def create(session: AsyncSession, user: User, work_id: uuid.UUID, title: str) -> Chapter:
    repository = PublicationRepository(session)
    work = await _book(repository, user, work_id)
    chapters = await repository.chapters_of(work.id)
    if len(chapters) >= MAX_CHAPTERS:
        raise Conflict("У книжці вже забагато розділів.", "too_many_chapters")
    chapter = Chapter(
        work_id=work.id,
        position=chapters[-1].position + 1 if chapters else 1,
        title=title,
    )
    repository.add_chapter(chapter)
    await session.commit()
    await session.refresh(chapter)
    return chapter


async def update(
    session: AsyncSession,
    user: User,
    work_id: uuid.UUID,
    chapter_id: uuid.UUID,
    *,
    title: str | None,
    body: str | None,
) -> Chapter:
    repository = PublicationRepository(session)
    work = await _book(repository, user, work_id)
    chapter = _find(await repository.chapters_of(work.id), chapter_id)
    published = chapter.status == ChapterStatus.PUBLISHED
    if published:
        require_may_publish(standing_of(user.profile))
        if body is not None and not body.strip():
            raise Conflict("Опублікований розділ не може бути порожнім.", "chapter_empty")
    if title is not None:
        chapter.title = title
    if body is not None:
        chapter.body = body
        chapter.word_count = count_words(body)
        chapters = await repository.chapters_of(work.id)
        name_by_text(work, chapters)
        if published:
            recount(work, chapters)
            await _count(session, work.id)
    await session.commit()
    await session.refresh(chapter)
    return chapter


async def set_published(
    session: AsyncSession, user: User, work_id: uuid.UUID, chapter_id: uuid.UUID, published: bool
) -> Chapter:
    repository = PublicationRepository(session)
    work = await _book(repository, user, work_id)
    chapters = await repository.chapters_of(work.id)
    chapter = _find(chapters, chapter_id)
    if published:
        require_may_publish(standing_of(user.profile))
        if not chapter.body.strip():
            raise Conflict("Порожній розділ не можна опублікувати.", "chapter_empty")
    chapter.status = ChapterStatus.PUBLISHED if published else ChapterStatus.DRAFT
    recount(work, chapters)
    await _count(session, work.id)
    await session.commit()
    await session.refresh(chapter)
    return chapter


async def delete(session: AsyncSession, user: User, work_id: uuid.UUID, chapter_id: uuid.UUID) -> None:
    repository = PublicationRepository(session)
    work = await _book(repository, user, work_id)
    chapters = await repository.chapters_of(work.id)
    chapter = _find(chapters, chapter_id)
    await repository.delete_chapter(chapter)
    rest = [other for other in chapters if other.id != chapter_id]
    # The uniqueness of positions is checked at commit, so closing the gap is safe.
    for position, other in enumerate(rest, start=1):
        other.position = position
    name_by_text(work, rest)
    recount(work, rest)
    await _count(session, work.id)
    await session.commit()
