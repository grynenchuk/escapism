"""Writing: drafts, chapters, submission. Status changes live in `editorial`."""

import re
import secrets
import uuid

from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import count_words, excerpt, html_to_text, sanitize_html, slugify
from app.domain.enums import ChapterStatus, WorkFormat, WorkStatus
from app.domain.permissions import Permission
from app.domain.workflow import AUTHOR_EDITABLE
from app.models import Chapter, User, Work, WorkEvent
from app.repositories.works import WorkRepository
from app.services import audit, media
from app.services.access import require

# Plain-text length limits, from the legacy tables.
TEXT_LIMIT = {WorkFormat.POST: 30_000, WorkFormat.ARTICLE: 30_000, WorkFormat.BOOK: 0}
CHAPTER_LIMIT = 1_000_000
MAX_TAGS = 8
_TAG = re.compile(r"[\w'’ʼ -]{1,32}")


def visible_to_staff(user: User) -> bool:
    return user.can(Permission.WORK_REVIEW) or user.can(Permission.WORK_EDIT_ANY)


def get_for(db: Session, user: User, work_id: uuid.UUID, *, lock: bool = False) -> Work:
    """A work the user may see in a workspace: their own, or any for editorial staff. Someone else's draft
    looks the same as a missing one."""
    work = WorkRepository(db).get(work_id, with_body=True, lock=lock)
    if work is None or (work.author_id != user.id and not visible_to_staff(user)):
        raise NotFound("Твір не знайдено.")
    return work


def can_edit(user: User, work: Work) -> bool:
    if user.can(Permission.WORK_EDIT_ANY):
        return True
    return work.author_id == user.id and work.status in AUTHOR_EDITABLE


def can_edit_chapters(user: User, work: Work) -> bool:
    """Books are often published in parts, so the author keeps adding chapters after the book is approved."""
    return can_edit(user, work) or (work.author_id == user.id and work.status == WorkStatus.PUBLISHED)


def _require_edit(allowed: bool) -> None:
    if not allowed:
        raise Forbidden("Зараз текст редагувати не можна: він у редакції або вже опублікований.", "locked")


def new_slug(db: Session, title: str) -> str:
    base = slugify(title)
    slug = base
    while WorkRepository(db).slug_taken(slug):
        slug = f"{base}-{secrets.token_hex(2)}"
    return slug


def clean_tags(names: list[str]) -> list[str]:
    tags = list(dict.fromkeys(re.sub(r"\s+", " ", n).strip(" #").lower() for n in names))
    tags = [t for t in tags if t]
    if len(tags) > MAX_TAGS:
        raise Invalid(f"Можна додати до {MAX_TAGS} міток.")
    if any(not _TAG.fullmatch(t) for t in tags):
        raise Invalid("Мітка може містити літери, цифри й дефіс, до 32 символів.")
    return tags


def create(db: Session, user: User, format: WorkFormat, title: str) -> Work:
    if not user.can(Permission.WORK_CREATE):
        raise Forbidden("Щоб публікувати, відкрий свій профіль для читачів.", "profile_required")
    work = Work(id=uuid.uuid4(), author_id=user.id, format=format, title=title, slug=new_slug(db, title))
    db.add(work)
    db.flush()  # the event refers to the work
    db.add(WorkEvent(work_id=work.id, actor_id=user.id, to_status=WorkStatus.DRAFT))
    db.commit()
    return work


def set_body(work: Work, html: str) -> None:
    body = sanitize_html(html)
    text = html_to_text(body)
    if len(text) > TEXT_LIMIT[WorkFormat(work.format)]:
        raise Invalid(
            "Текст задовгий для цього формату. Для великої прози обери книгу з розділами.", "too_long"
        )
    work.body, work.body_text = body, text
    work.word_count, work.excerpt = count_words(text), excerpt(text)


def update(db: Session, user: User, work_id: uuid.UUID, changes: dict) -> Work:
    """`changes` holds only the fields that were sent."""
    work = get_for(db, user, work_id, lock=True)
    _require_edit(can_edit(user, work))
    repo = WorkRepository(db)

    if "title" in changes and changes["title"] != work.title:
        work.title, work.title_generated = changes["title"], False
        if work.published_at is None:  # published addresses never change
            work.slug = new_slug(db, work.title)
    if "summary" in changes:
        work.summary = changes["summary"]
    if "direction_id" in changes or "genre_id" in changes:
        direction = changes.get("direction_id", work.direction_id)
        genre = (
            changes.get("genre_id", work.genre_id)
            if direction == work.direction_id
            else changes.get("genre_id")
        )
        if direction and direction not in {d.id for d in repo.directions()}:
            raise Invalid("Такого напряму немає.")
        if genre and not (direction and repo.genre(direction, genre)):
            raise Invalid("Цей жанр не належить до обраного напряму.")
        work.direction_id, work.genre_id = direction, genre
    if "tags" in changes:
        work.tags = repo.tags_by_name(clean_tags(changes["tags"]))
    if "cover_id" in changes and changes["cover_id"] != work.cover_id:
        work.cover_id = media.usable(db, user, changes["cover_id"])
    if "body" in changes:
        if work.format == WorkFormat.BOOK:
            raise Invalid("Текст книги складається з розділів.")
        set_body(work, changes["body"])
    if work.author_id != user.id:
        audit.record(db, user, "work.edit", "work", work.id, work.title, fields=sorted(changes))
    db.commit()
    db.refresh(work)
    return work


def check_ready(work: Work) -> None:
    """What an editor needs before a work can be reviewed."""
    missing = []
    if not work.direction_id:
        missing.append("обери напрям")
    if work.format == WorkFormat.BOOK:
        if not any(c.status == ChapterStatus.PUBLISHED and c.word_count for c in work.chapters):
            missing.append("познач готовим хоча б один розділ із текстом")
    elif not work.word_count:
        missing.append("додай текст")
    if not work.author.is_public:
        missing.append("відкрий свій профіль")
    if missing:
        raise Invalid("Перед поданням: " + ", ".join(missing) + ".", "not_ready")


def delete(db: Session, user: User, work_id: uuid.UUID) -> None:
    """Authors may remove their own work at any time: the terms of use promise it."""
    work = get_for(db, user, work_id, lock=True)
    if work.author_id != user.id:
        require(user, Permission.WORK_DELETE_ANY)
        audit.record(db, user, "work.delete", "work", work.id, work.title, author=str(work.author_id))
    db.delete(work)
    db.commit()


# Chapters


def _chapter_for(db: Session, user: User, chapter_id: uuid.UUID) -> tuple[Work, Chapter]:
    chapter = WorkRepository(db).chapter_by_id(chapter_id)
    if chapter is None:
        raise NotFound("Розділ не знайдено.")
    work = get_for(db, user, chapter.work_id, lock=True)
    return work, chapter


def get_chapter(db: Session, user: User, chapter_id: uuid.UUID) -> Chapter:
    return _chapter_for(db, user, chapter_id)[1]


def _recount(db: Session, work: Work) -> None:
    db.flush()
    db.expire(work, ["chapters"])
    ready = [c for c in work.chapters if c.status == ChapterStatus.PUBLISHED]
    work.word_count = sum(c.word_count for c in ready)
    work.excerpt = excerpt(work.summary or (ready[0].body_text if ready else ""))


def add_chapter(db: Session, user: User, work_id: uuid.UUID, title: str) -> Chapter:
    work = get_for(db, user, work_id, lock=True)
    if work.format != WorkFormat.BOOK:
        raise Conflict("Розділи має лише книга.")
    _require_edit(can_edit_chapters(user, work))
    position = max((c.position for c in work.chapters), default=0) + 1
    chapter = Chapter(id=uuid.uuid4(), work_id=work.id, position=position, title=title)
    db.add(chapter)
    db.commit()
    return chapter


def update_chapter(db: Session, user: User, chapter_id: uuid.UUID, changes: dict) -> Chapter:
    work, chapter = _chapter_for(db, user, chapter_id)
    _require_edit(can_edit_chapters(user, work))
    if "title" in changes:
        chapter.title = changes["title"]
    if "body" in changes:
        body = sanitize_html(changes["body"])
        text = html_to_text(body)
        if len(text) > CHAPTER_LIMIT:
            raise Invalid("Розділ задовгий. Поділи його на кілька.", "too_long")
        chapter.body, chapter.body_text, chapter.word_count = body, text, count_words(text)
    if "status" in changes:
        chapter.status = changes["status"]
    _recount(db, work)
    db.commit()
    db.refresh(chapter)
    return chapter


def delete_chapter(db: Session, user: User, chapter_id: uuid.UUID) -> None:
    work, chapter = _chapter_for(db, user, chapter_id)
    _require_edit(can_edit_chapters(user, work))
    db.delete(chapter)
    db.flush()
    db.expire(work, ["chapters"])
    for position, item in enumerate(work.chapters, start=1):
        item.position = position
    _recount(db, work)
    db.commit()


def order_chapters(db: Session, user: User, work_id: uuid.UUID, ids: list[uuid.UUID]) -> Work:
    work = get_for(db, user, work_id, lock=True)
    _require_edit(can_edit_chapters(user, work))
    chapters = {c.id: c for c in work.chapters}
    if len(ids) != len(chapters) or set(ids) != set(chapters):
        raise Conflict("Список розділів змінився. Онови сторінку.")
    for position, chapter_id in enumerate(ids, start=1):
        chapters[chapter_id].position = position
    _recount(db, work)
    db.commit()
    return work
