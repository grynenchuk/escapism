"""Public reading catalogue and the author's private draft shelf."""

import re
import secrets
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import set_committed_value

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import count_words, first_lines, opening, slugify, without_addresses
from app.modules.analytics import tracking
from app.modules.publications import chapters as book_chapters
from app.modules.publications.facts import WorkFacts, facts_of
from app.modules.publications.models import (
    UNTITLED,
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
from app.modules.publications.schemas import WorkCard
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users import service as users
from app.modules.users.appearance import is_premium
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
    followed_by: uuid.UUID | None = None,
    unliked_by: uuid.UUID | None = None,
    tag: str = "",
) -> tuple[list[Work], int]:
    return await PublicationRepository(session).catalogue(
        q=q.strip(),
        category_id=category_id,
        format=format.value if format else None,
        sort=sort,
        limit=limit,
        offset=offset,
        author_id=author_id,
        followed_by=followed_by,
        unliked_by=unliked_by,
        tag=tag.strip(" #").lower(),
    )


async def categories(session: AsyncSession) -> tuple[list[Category], dict[str, int]]:
    return await PublicationRepository(session).categories()


async def author_categories(session: AsyncSession, author_id: uuid.UUID) -> list[tuple[Category, int]]:
    return await PublicationRepository(session).author_categories(author_id)


async def _viewed(session: AsyncSession, work: Work, visitor: tracking.Visitor | None) -> None:
    """Counts a view once per reader and day; see app/modules/analytics/tracking.py."""
    if visitor is not None and await tracking.record_view(
        session, work.id, work.author_id, visitor, opened=True
    ):
        # A view is not an edit: `updated_at` stays.
        await PublicationRepository(session).count_view(work.id)
        set_committed_value(work, "view_count", work.view_count + 1)
    await session.commit()


async def record_seen(session: AsyncSession, ids: Sequence[uuid.UUID], visitor: tracking.Visitor) -> None:
    """Counts a view of each work whose card was on the reader's screen. Seeing the card and opening the
    work on one day is one view. Works that are not public are passed over."""
    if not tracking.counted(visitor):
        return
    repository = PublicationRepository(session)
    # Always in the same order, so that two reports at once cannot wait for each other.
    for work_id, author_id in await repository.public_owners(set(ids)):
        if await tracking.record_view(session, work_id, author_id, visitor, opened=False):
            await repository.count_view(work_id)
    await session.commit()


async def get_public(session: AsyncSession, slug: str, visitor: tracking.Visitor | None = None) -> Work:
    work = await PublicationRepository(session).by_slug(slug)
    if work is None:
        raise NotFound("Твір не знайдено.")
    await _viewed(session, work, visitor)
    return work


async def public_work(session: AsyncSession, slug: str) -> Work | None:
    """A public work for another module to refer to. Does not count a view."""
    return await PublicationRepository(session).by_slug(slug)


async def opening_of(session: AsyncSession, slug: str) -> str:
    """How a public work begins, line by line; a book begins with its first chapter. Counts no view:
    it is also asked for in advance, and the page reports the card once it was seen."""
    repository = PublicationRepository(session)
    work = await repository.by_slug(slug)
    if work is None:
        raise NotFound("Твір не знайдено.")
    if work.body.strip():
        return opening(work.body)
    chapter = await repository.chapter(work.id, 1)
    return opening(chapter.body) if chapter is not None else ""


async def is_public_work_of(session: AsyncSession, user: User, work_id: uuid.UUID) -> bool:
    return bool(await PublicationRepository(session).public_by_ids([work_id], author_id=user.id))


async def public_cards(session: AsyncSession, ids: Sequence[uuid.UUID]) -> list[WorkCard]:
    """Those of these works that the public may see now, in the order asked for."""
    found = {work.id: work for work in await PublicationRepository(session).public_by_ids(ids)}
    return [WorkCard.of(found[one]) for one in ids if one in found]


async def public_cards_by_slug(session: AsyncSession, slugs: Sequence[str]) -> list[WorkCard]:
    """Those of these works that the public may see now."""
    return [WorkCard.of(work) for work in await PublicationRepository(session).public_by_slugs(slugs)]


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


async def get_chapter(
    session: AsyncSession, slug: str, position: int, visitor: tracking.Visitor | None = None
) -> Chapter:
    chapter = await public_chapter(session, slug, position)
    await _viewed(session, chapter.work, visitor)
    return chapter


async def reposts(session: AsyncSession, slug: str, limit: int, offset: int) -> tuple[list[Work], int]:
    profile = await author(session, slug)
    return await PublicationRepository(session).reposts(profile.user_id, limit, offset)


async def saved(session: AsyncSession, user_id: uuid.UUID, limit: int, offset: int) -> tuple[list[Work], int]:
    return await PublicationRepository(session).saved(user_id, limit, offset)


async def count_reposts(session: AsyncSession, user_id: uuid.UUID) -> int:
    return await PublicationRepository(session).count_reposts(user_id)


async def home(session: AsyncSession) -> tuple[list[Work], list[Category], dict[str, int]]:
    works, _ = await catalogue(session, limit=12)
    category_rows, category_counts = await categories(session)
    category_items = [category for category in category_rows if category.parent_id is None]
    return works, category_items, category_counts


class ProfileClosed(NotFound):
    """The address is somebody's, but they have not opened their page to others."""

    code = "profile_closed"

    def __init__(self) -> None:
        super().__init__("Профіль закритий.")


async def author(session: AsyncSession, slug: str) -> Profile:
    repository = PublicationRepository(session)
    profile = await repository.author_by_slug(slug)
    if profile is None:
        if await repository.has_closed_profile(slug):
            raise ProfileClosed()
        raise NotFound("Автора не знайдено.")
    return profile


async def is_public_author(session: AsyncSession, user_id: uuid.UUID) -> bool:
    return await PublicationRepository(session).is_public_author(user_id)


async def _facts(session: AsyncSession, works: list[Work]) -> list[WorkFacts]:
    rubrics = await PublicationRepository(session).top_rubrics()
    return [facts_of(work, rubrics.get(work.category_id or "")) for work in works]


async def work_facts(session: AsyncSession, work_id: uuid.UUID) -> WorkFacts | None:
    found = await _facts(session, await PublicationRepository(session).with_texts(work_id=work_id))
    return found[0] if found else None


async def facts_of_author(session: AsyncSession, author_id: uuid.UUID) -> list[WorkFacts]:
    return await _facts(session, await PublicationRepository(session).with_texts(author_id=author_id))


MAX_TAGS = 8
MAX_PINNED = 3
PREMIUM_MAX_PINNED = 6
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
    named = title.strip()
    title = named or UNTITLED
    work = Work(author_id=user.id, format=format.value, title=title, unnamed=not named, slug=_new_slug(title))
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
    if work is None:
        raise NotFound("Твір не знайдено.")
    return work


async def _count(session: AsyncSession, work_id: uuid.UUID) -> None:
    """Keeps the author's statistics in step with what readers can open."""
    # Imported here: the honours read works, so they import this module.
    from app.modules.achievements import service as honours

    await honours.work_changed(session, work_id)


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
    from app.modules.achievements import service as honours
    from app.modules.wallet import rewards

    await rewards.award(session, user.id, "publication", str(work.id))
    if user.profile.editorial_ok:
        await notify(
            session,
            await users.ids_with(session, Permission.WORK_EDIT_ANY),
            user.id,
            NotificationKind.EDITORIAL_NEW,
            group=f"editorial:{work.id}",
            subject=work.title,
            link=f"/works/{work.slug}",
        )
    await honours.work_changed(session, work.id)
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
    await _count(session, work.id)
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
        most = PREMIUM_MAX_PINNED if is_premium(user.profile.premium_until) else MAX_PINNED
        if await repository.pinned_count(user.id) >= most:
            raise Conflict(f"Закріпити можна не більше {most} творів.", "too_many_pinned")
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
    feedback_wanted: str | None = None,
    edition: dict[str, str] | None = None,
    frame: str | None = None,
    align: str | None = None,
    line_align: str | None = None,
) -> Work:
    require(permissions_of(user), Permission.WORK_CREATE)
    repository = PublicationRepository(session)
    work = await repository.draft_for(work_id, user.id)
    if work is None:
        raise NotFound("Твір не знайдено.")
    published = work.status == WorkStatus.PUBLISHED
    if published:
        # A change to a public text reaches readers at once, so it asks what publishing asks.
        require_may_publish(standing_of(user.profile))

    if title is not None:
        title = title.strip()
        if not title and work.unnamed:
            title = None  # still without a name: the text decides below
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
    if title is not None and (title != work.title or work.unnamed):
        work.title, work.unnamed = title or UNTITLED, not title
        # A published work keeps its address: readers already hold links to it.
        if not published:
            work.slug = _new_slug(work.title)
    if summary is not None:
        work.summary = summary.strip()
    if body is not None:
        work.body = body
        work.excerpt = first_lines(without_addresses(body))
        if work.format == WorkFormat.BOOK:
            book_chapters.recount(work, await repository.chapters_of(work.id))
        else:
            work.word_count = count_words(without_addresses(body))
    if work.unnamed and (title is not None or body is not None):
        book = work.format == WorkFormat.BOOK
        book_chapters.name_by_text(work, await repository.chapters_of(work.id) if book else [])
    if category_id is not None:
        if category_id and await repository.category(category_id) is None:
            raise Invalid("Обраної рубрики не існує.", "category_not_found")
        work.category_id = category_id or None
    if feedback_wanted is not None:
        work.feedback_wanted = feedback_wanted
    if edition is not None:
        work.edition = edition
    if frame is not None and frame != work.frame:
        # Imported here: the shop knows the wallet, which counts works.
        from app.modules.shop import service as shop

        # The free frames are not things of the shop, so nothing is missing for them.
        if missing := await shop.not_owned(session, user, {f"story-frame-{frame}"} if frame else set()):
            raise Forbidden(f"Спершу відкрий у магазині: {', '.join(missing)}.", "not_owned")
        work.frame = frame
    if align is not None:
        work.align = align
    if line_align is not None:
        work.line_align = line_align
    if tags is not None:
        work.tags = await repository.tags_named(clean_tags(tags))
    if published:
        await _count(session, work.id)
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
    from app.modules.achievements import service as honours

    await honours.work_removed(session, work.id)
    # Its likes go with it, and so does the news of them.
    from app.modules.social.notify import retract

    await retract(session, user.id, f"work-like:{work.id}")
    await session.delete(work)
    await session.commit()
    return cover


def normalize_text(value: str) -> str:
    """Keep user text as plain text; the React reader escapes it by rendering normal text nodes."""
    return re.sub(r"\r\n?", "\n", value).strip()
