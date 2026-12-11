import re
import uuid

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.errors import Conflict, Invalid, NotFound
from app.core.text import slugify
from app.domain.permissions import Permission
from app.models import Direction, Genre, Tag, User, Work, WorkTag
from app.repositories.works import WorkRepository
from app.services import audit
from app.services.access import require
from app.services.works import clean_tags


def _new_key(label: str, taken: set[str], limit: int) -> str:
    key = base = re.sub(r"-", "_", slugify(label, "rozdil"))[: limit - 3]
    n = 2
    while key in taken:
        key, n = f"{base}_{n}", n + 1
    return key


def _direction(db: Session, direction_id: str) -> Direction:
    item = db.get(Direction, direction_id)
    if item is None:
        raise NotFound("Напрям не знайдено.")
    return item


def create_direction(db: Session, actor: User, label: str) -> Direction:
    require(actor, Permission.TAXONOMY_MANAGE)
    existing = WorkRepository(db).directions()
    item = Direction(
        id=_new_key(label, {d.id for d in existing}, 30),
        label=label,
        position=max((d.position for d in existing), default=-1) + 1,
    )
    db.add(item)
    audit.record(db, actor, "direction.create", "direction", item.id, label)
    db.commit()
    return item


def create_genre(db: Session, actor: User, direction_id: str, label: str) -> Genre:
    require(actor, Permission.TAXONOMY_MANAGE)
    direction = _direction(db, direction_id)
    item = Genre(
        direction_id=direction.id,
        id=_new_key(label, {g.id for g in direction.genres}, 40),
        label=label,
        position=max((g.position for g in direction.genres), default=-1) + 1,
    )
    db.add(item)
    audit.record(db, actor, "genre.create", "genre", f"{direction.id}:{item.id}", label)
    db.commit()
    return item


def rename(db: Session, actor: User, direction_id: str, genre_id: str | None, label: str) -> None:
    require(actor, Permission.TAXONOMY_MANAGE)
    item = db.get(Genre, (direction_id, genre_id)) if genre_id else _direction(db, direction_id)
    if item is None:
        raise NotFound("Жанр не знайдено.")
    kind = "genre" if genre_id else "direction"
    audit.record(db, actor, f"{kind}.rename", kind, item.id, label, previous=item.label)
    item.label = label
    db.commit()


def delete(db: Session, actor: User, direction_id: str, genre_id: str | None) -> None:
    """Only unused entries can go, so no work silently loses its classification."""
    require(actor, Permission.TAXONOMY_MANAGE)
    item = db.get(Genre, (direction_id, genre_id)) if genre_id else _direction(db, direction_id)
    if item is None:
        raise NotFound("Жанр не знайдено.")
    used = select(func.count()).select_from(Work).where(Work.direction_id == direction_id)
    if genre_id:
        used = used.where(Work.genre_id == genre_id)
    if count := db.scalar(used):
        raise Conflict(f"Використовується у творах: {count}. Спершу зміни їхню рубрику.", "in_use")
    kind = "genre" if genre_id else "direction"
    audit.record(db, actor, f"{kind}.delete", kind, item.id, item.label)
    db.delete(item)
    db.commit()


def rename_tag(db: Session, actor: User, tag_id: uuid.UUID, name: str) -> Tag:
    """Renaming to an existing tag merges the two."""
    require(actor, Permission.TAXONOMY_MANAGE)
    tag = db.get(Tag, tag_id)
    if tag is None:
        raise NotFound("Мітку не знайдено.")
    cleaned = clean_tags([name])
    if not cleaned:
        raise Invalid("Введи назву мітки.")
    previous, other = tag.name, db.scalar(select(Tag).where(Tag.name == cleaned[0], Tag.id != tag.id))
    if other:
        already = select(WorkTag.work_id).where(WorkTag.tag_id == other.id)
        db.execute(
            update(WorkTag)
            .where(WorkTag.tag_id == tag.id, WorkTag.work_id.not_in(already))
            .values(tag_id=other.id)
            .execution_options(synchronize_session=False)
        )
        db.delete(tag)
        tag = other
    else:
        tag.name = cleaned[0]
    audit.record(
        db, actor, "tag.merge" if other else "tag.rename", "tag", tag.id, tag.name, previous=previous
    )
    db.commit()
    return tag


def delete_tag(db: Session, actor: User, tag_id: uuid.UUID) -> None:
    require(actor, Permission.TAXONOMY_MANAGE)
    tag = db.get(Tag, tag_id)
    if tag is None:
        raise NotFound("Мітку не знайдено.")
    audit.record(db, actor, "tag.delete", "tag", tag.id, tag.name)
    db.delete(tag)
    db.commit()
