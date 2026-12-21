"""Public reading catalogue and the author's private draft shelf."""

import re
import secrets
import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import count_words, excerpt, slugify
from app.modules.publications import chapters as book_chapters
from app.modules.publications.models import (
    Category,
    Chapter,
    ChapterStatus,
    Work,
    WorkFormat,
    WorkStatus,
    WorkVersion,
)
from app.modules.publications.publishing import require_may_publish
from app.modules.publications.repository import PublicationRepository
from app.modules.users.models import Profile, User
from app.modules.users.permissions import Permission, permissions_of, require, standing_of


async def catalogue(
    session: AsyncSession,
    *,
    q: str = "",
    category_id: str | None = None,
    format: WorkFormat | None = None,
    sort: str = "newest",
    limit: int = 24,
    offset: int = 0,
    author_id: uuid.UUID | None = None,
) -> tuple[list[Work], int]:
    return await PublicationRepository(session).catalogue(
        q=q.strip(),
        category_id=category_id,
        format=format.value if format else None,
        sort=sort,
        limit=limit,
        offset=offset,
        author_id=author_id,
    )


async def categories(session: AsyncSession) -> tuple[list[Category], dict[str, int]]:
    return await PublicationRepository(session).categories()


async def author_categories(session: AsyncSession, author_id: uuid.UUID) -> list[tuple[Category, int]]:
    return await PublicationRepository(session).author_categories(author_id)


async def get_public(session: AsyncSession, slug: str) -> Work:
    work = await PublicationRepository(session).by_slug(slug)
    if work is None:
        raise NotFound("Твір не знайдено.")
    work.view_count += 1
    await session.commit()
    return work


async def public_work(session: AsyncSession, slug: str) -> Work | None:
    """A public work for another module to refer to. Does not count a view."""
    return await PublicationRepository(session).by_slug(slug)


async def public_chapter(session: AsyncSession, slug: str, position: int) -> Chapter:
    """A published chapter of a public book. Does not count a view."""
    repository = PublicationRepository(session)
    work = await repository.by_slug(slug)
    if work is None:
        raise NotFound("Твір не знайдено.")
    if work.format != WorkFormat.BOOK:
        raise NotFound("Розділ не знайдено.")
    chapter = await repository.chapter(work.id, position)
    if chapter is None:
        raise NotFound("Розділ не знайдено.")
    return chapter


async def get_chapter(session: AsyncSession, slug: str, position: int) -> Chapter:
    chapter = await public_chapter(session, slug, position)
    chapter.work.view_count += 1
    await session.commit()
    return chapter


async def public_chapter(session: AsyncSession, work: Work, position: int) -> Chapter | None:
    """A published chapter of a public work, for another module. Does not count a view."""
    return await PublicationRepository(session).chapter(work.id, position)


async def public_addresses(session: AsyncSession, limit: int) -> list[tuple[str, str, datetime]]:
    return await PublicationRepository(session).public_addresses(limit)


async def home(session: AsyncSession) -> tuple[list[Work], list[Category], dict[str, int]]:
    works, _ = await catalogue(session, limit=12)
    category_rows, category_counts = await categories(session)
    category_items = [category for category in category_rows if category.parent_id is None]
    return works, category_items, category_counts


async def author(session: AsyncSession, slug: str) -> Profile:
    profile = await PublicationRepository(session).author_by_slug(slug)
    if profile is None:
        raise NotFound("Автора не знайдено.")
    return profile


MAX_TAGS = 8
MAX_PINNED = 3
_TAG = re.compile(r"[\w'’ʼ -]{1,32}")


def clean_tags(names: list[str]) -> list[str]:
    tags = list(dict.fromkeys(re.sub(r"\s+", " ", name).strip(" #").lower() for name in names))
    tags = [tag for tag in tags if tag]
    if len(tags) > MAX_TAGS:
        raise Invalid(f"Можна додати до {MAX_TAGS} міток.", "too_many_tags")
    if not all(_TAG.fullmatch(tag) for tag in tags):
        raise Invalid("Мітка може містити літери, цифри й дефіс, до 32 символів.", "bad_tag")
    return tags


def _new_slug(title: str) -> str:
    base = slugify(title, "tvir", 90)
    return f"{base}-{secrets.token_hex(3)}"


async def create_draft(session: AsyncSession, user: User, format: WorkFormat, title: str) -> Work:
    require(permissions_of(user), Permission.WORK_CREATE)
    work = Work(author_id=user.id, format=format.value, title=title.strip(), slug=_new_slug(title))
    session.add(work)
    await session.commit()
    await session.refresh(work)
    return work


async def drafts(session: AsyncSession, user: User) -> list[Work]:
    require(permissions_of(user), Permission.WORK_CREATE)
    return await PublicationRepository(session).managed_for(user.id)


async def get_draft(session: AsyncSession, user: User, work_id: uuid.UUID) -> Work:
    require(permissions_of(user), Permission.WORK_CREATE)
    work = await PublicationRepository(session).owned_draft(work_id, user.id)
    if work is None or work.status != WorkStatus.DRAFT:
        raise NotFound("Чернетку не знайдено.")
    return work


async def publish_draft(session: AsyncSession, user: User, work_id: uuid.UUID) -> Work:
    require(permissions_of(user), Permission.WORK_CREATE)
    work = await PublicationRepository(session).draft_for(work_id, user.id)
    if work is None or work.status != WorkStatus.DRAFT:
        raise NotFound("Чернетку не знайдено.")
    if not user.profile.is_public:
        raise Forbidden("Спершу відкрий профіль для читачів у налаштуваннях.", "profile_required")
    require_may_publish(standing_of(user.profile))
    work.status = WorkStatus.PUBLISHED
    work.published_at = datetime.now(UTC)
    if work.format == WorkFormat.BOOK:
        # Chapters written before the book went public go out with it; empty ones stay drafts.
        chapters = await PublicationRepository(session).chapters_of(work.id)
        for chapter in chapters:
            if chapter.body.strip():
                chapter.status = ChapterStatus.PUBLISHED
        book_chapters.recount(work, chapters)
    # Imported here: the wallet counts works, so it imports this module's models.
    from app.modules.wallet import rewards

    await rewards.award(session, user.id, "publication", str(work.id))
    await session.commit()
    await session.refresh(work)
    return work


async def unpublish_draft(session: AsyncSession, user: User, work_id: uuid.UUID) -> Work:
    """Takes a published work back to draft so the author can edit it again."""
    require(permissions_of(user), Permission.WORK_CREATE)
    work = await PublicationRepository(session).managed_for_update(work_id, user.id)
    if work is None or work.status != WorkStatus.PUBLISHED:
        raise NotFound("Опублікований твір не знайдено.")
    work.status = WorkStatus.DRAFT
    work.published_at = None
    work.pinned_at = None
    await session.commit()
    await session.refresh(work)
    return work


async def set_pinned(session: AsyncSession, user: User, work_id: uuid.UUID, pinned: bool) -> Work:
    require(permissions_of(user), Permission.WORK_CREATE)
    repository = PublicationRepository(session)
    work = await repository.managed_for_update(work_id, user.id)
    if work is None or work.status != WorkStatus.PUBLISHED:
        raise NotFound("Опублікований твір не знайдено.")
    if pinned and work.pinned_at is None:
        if await repository.pinned_count(user.id) >= MAX_PINNED:
            raise Conflict(f"Закріпити можна не більше {MAX_PINNED} творів.", "too_many_pinned")
        work.pinned_at = datetime.now(UTC)
    elif not pinned:
        work.pinned_at = None
    await session.commit()
    await session.refresh(work)
    return work


async def update_draft(
    session: AsyncSession,
    user: User,
    work_id: uuid.UUID,
    *,
    title: str | None,
    summary: str | None,
    body: str | None,
    category_id: str | None,
    tags: list[str] | None = None,
) -> Work:
    require(permissions_of(user), Permission.WORK_CREATE)
    repository = PublicationRepository(session)
    work = await repository.draft_for(work_id, user.id)
    if work is None or work.status != WorkStatus.DRAFT:
        raise NotFound("Чернетку не знайдено.")

    changed = any(
        value is not None and value != current
        for value, current in (
            (title, work.title),
            (summary, work.summary),
            (body, work.body),
            (category_id, work.category_id),
        )
    )
    if changed:
        number = (
            await session.scalar(
                select(WorkVersion.number)
                .where(WorkVersion.work_id == work.id)
                .order_by(WorkVersion.number.desc())
                .limit(1)
            )
            or 0
        ) + 1
        session.add(
            WorkVersion(
                work_id=work.id,
                number=number,
                editor_id=user.id,
                title=work.title,
                summary=work.summary,
                body=work.body,
            )
        )

    # A new address only for a new title: every save sends the title, and links must keep working.
    if title is not None and title.strip() != work.title:
        work.title = title.strip()
        work.slug = _new_slug(work.title)
    if summary is not None:
        work.summary = summary.strip()
    if body is not None:
        work.body = body
        work.excerpt = excerpt(body)
        if work.format == WorkFormat.BOOK:
            book_chapters.recount(work, await repository.chapters_of(work.id))
        else:
            work.word_count = count_words(body)
    if category_id is not None:
        if category_id and await repository.category(category_id) is None:
            raise Invalid("Обраної рубрики не існує.", "category_not_found")
        work.category_id = category_id or None
    if tags is not None:
        work.tags = await repository.tags_named(clean_tags(tags))
    await session.commit()
    await session.refresh(work)
    return work


async def delete_draft(session: AsyncSession, user: User, work_id: uuid.UUID) -> str | None:
    """Returns the name of the cover file, which the caller removes."""
    require(permissions_of(user), Permission.WORK_CREATE)
    work = await PublicationRepository(session).draft_for(work_id, user.id)
    if work is None:
        raise NotFound("Чернетку не знайдено.")
    cover = work.cover
    await session.delete(work)
    await session.commit()
    return cover


def normalize_text(value: str) -> str:
    """Keep user text as plain text; the React reader escapes it by rendering normal text nodes."""
    return re.sub(r"\r\n?", "\n", value).strip()
