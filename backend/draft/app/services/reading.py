"""What a reader keeps: likes, bookmarks, follows, progress, collections."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func
from sqlalchemy.orm import Session

from app.core.errors import Conflict, Invalid, NotFound
from app.models import (
    Bookmark,
    Collection,
    CollectionItem,
    CommentBlock,
    Follow,
    Like,
    Profile,
    ReadingProgress,
    User,
    Work,
)  # fmt: skip
from app.repositories.reading import ReadingRepository
from app.repositories.works import WorkRepository

MAX_COLLECTIONS = 50


def _public_work(db: Session, work_id: uuid.UUID) -> Work:
    work = WorkRepository(db).public_by_id(work_id)
    if work is None:
        raise NotFound("Твір не знайдено.")
    return work


def set_like(db: Session, user: User, work_id: uuid.UUID, on: bool) -> int:
    _public_work(db, work_id)
    repo = ReadingRepository(db)
    repo.set_membership(Like, on, work_id=work_id, user_id=user.id)
    db.commit()
    return repo.count(Like, work_id=work_id)


def set_bookmark(db: Session, user: User, work_id: uuid.UUID, on: bool) -> None:
    if on:
        _public_work(db, work_id)
    ReadingRepository(db).set_membership(Bookmark, on, work_id=work_id, user_id=user.id)
    db.commit()


def set_follow(db: Session, user: User, author_id: uuid.UUID, on: bool) -> None:
    if author_id == user.id:
        raise Invalid("Стежити за собою не можна.")
    profile = db.get(Profile, author_id)
    if on and (profile is None or not profile.is_public):
        raise NotFound("Автора не знайдено.")
    ReadingRepository(db).set_membership(Follow, on, follower_id=user.id, author_id=author_id)
    db.commit()


def set_block(db: Session, user: User, blocked_id: uuid.UUID, on: bool) -> None:
    if blocked_id == user.id or db.get(Profile, blocked_id) is None:
        raise Invalid("Цього читача не можна заблокувати.")
    ReadingRepository(db).set_membership(CommentBlock, on, owner_id=user.id, blocked_id=blocked_id)
    db.commit()


def save_progress(
    db: Session, user: User, work_id: uuid.UUID, percent: int, chapter: int | None, at: datetime
) -> bool:
    _public_work(db, work_id)
    now = datetime.now(UTC)
    if at.tzinfo is None or at > now + timedelta(minutes=5):
        raise Invalid("Неправильний час позначки читання.")
    work = db.get_one(Work, work_id)
    last = max((c.position for c in work.chapters if c.status == "published"), default=None)
    finished = percent >= 97 and (chapter is None or chapter == last)
    saved = ReadingRepository(db).save_progress(
        {
            "user_id": user.id,
            "work_id": work_id,
            "percent": percent,
            "chapter_position": chapter,
            "finished": finished,
            "updated_at": at,
        }
    )
    db.commit()
    return saved


def forget(db: Session, user: User, work_id: uuid.UUID | None) -> None:
    """Removes one work from the reading history, or the whole history."""
    query = delete(ReadingProgress).where(ReadingProgress.user_id == user.id)
    if work_id:
        query = query.where(ReadingProgress.work_id == work_id)
    db.execute(query)
    db.commit()


def own_collection(db: Session, user: User, collection_id: uuid.UUID) -> Collection:
    item = db.get(Collection, collection_id)
    if item is None or item.owner_id != user.id:
        raise NotFound("Добірку не знайдено.")
    return item


def create_collection(db: Session, user: User, title: str, description: str) -> Collection:
    if ReadingRepository(db).count(Collection, owner_id=user.id) >= MAX_COLLECTIONS:
        raise Conflict(f"Можна створити до {MAX_COLLECTIONS} добірок.")
    item = Collection(id=uuid.uuid4(), owner_id=user.id, title=title, description=description)
    db.add(item)
    db.commit()
    return item


def update_collection(db: Session, user: User, collection_id: uuid.UUID, changes: dict) -> Collection:
    item = own_collection(db, user, collection_id)
    for field, value in changes.items():
        setattr(item, field, value)
    db.commit()
    return item


def delete_collection(db: Session, user: User, collection_id: uuid.UUID) -> None:
    db.delete(own_collection(db, user, collection_id))
    db.commit()


def set_in_collection(
    db: Session, user: User, collection_id: uuid.UUID, work_id: uuid.UUID, on: bool
) -> None:
    item = own_collection(db, user, collection_id)
    if on:
        _public_work(db, work_id)
    ReadingRepository(db).set_membership(CollectionItem, on, collection_id=item.id, work_id=work_id)
    item.updated_at = func.now()
    db.commit()
