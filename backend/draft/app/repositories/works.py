import re
import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import ColumnElement, Select, and_, case, delete, func, literal, or_, select, update
from sqlalchemy.orm import Session, selectinload, undefer

from app.domain.enums import ChapterStatus, UserStatus, WorkStatus
from app.models import (
    Bookmark,
    Chapter,
    Comment,
    Direction,
    Follow,
    Genre,
    Like,
    Profile,
    ReadingProgress,
    Tag,
    User,
    Work,
    WorkEvent,
    WorkTag,
)  # fmt: skip


def prefix_query(q: str) -> str:
    """PostgreSQL has no Ukrainian stemmer. Trimming the ending and matching by prefix covers most case
    forms: "садок", "садку" and "садками" all match `сад:*`."""
    terms = []
    for word in re.findall(r"\w+", q.lower())[:8]:
        cut = 0 if len(word) < 4 else 1 if len(word) == 4 else 2
        terms.append(f"{word[: len(word) - cut]}:*")
    return " & ".join(terms)


class WorkRepository:
    def __init__(self, db: Session):
        self.db = db

    @staticmethod
    def public_filter() -> ColumnElement[bool]:
        """The one rule for public visibility: published, by an active author with an open profile."""
        open_author = (
            select(Profile.user_id)
            .join(User, User.id == Profile.user_id)
            .where(Profile.is_public, User.status == UserStatus.ACTIVE)
        )
        return and_(Work.status == WorkStatus.PUBLISHED, Work.author_id.in_(open_author))

    def public(self) -> Select[tuple[Work]]:
        return select(Work).where(self.public_filter())

    # Single works

    def get(self, work_id: uuid.UUID, with_body: bool = False, lock: bool = False) -> Work | None:
        query = select(Work).where(Work.id == work_id)
        if with_body:
            query = query.options(undefer(Work.body), selectinload(Work.chapters))
        if lock:
            query = query.with_for_update(of=Work).execution_options(populate_existing=True)
        return self.db.scalar(query)

    def public_by_id(self, work_id: uuid.UUID) -> Work | None:
        return self.db.scalar(self.public().where(Work.id == work_id))

    def public_by_slug(self, slug: str) -> Work | None:
        return self.db.scalar(
            self.public().where(Work.slug == slug).options(undefer(Work.body), selectinload(Work.chapters))
        )

    def slug_taken(self, slug: str) -> bool:
        return self.db.scalar(select(Work.id).where(Work.slug == slug)) is not None

    # Lists

    def catalogue(
        self,
        *,
        q: str = "",
        direction: str | None = None,
        genre: str | None = None,
        format: str | None = None,
        tag: str | None = None,
        author_id: uuid.UUID | None = None,
        sort: str = "newest",
        limit: int,
        offset: int,
    ) -> tuple[list[Work], int]:
        query = self.public()
        if direction:
            query = query.where(Work.direction_id == direction)
        if genre:
            query = query.where(Work.genre_id == genre)
        if format:
            query = query.where(Work.format == format)
        if tag:
            query = query.where(Work.tags.any(Tag.name == tag.lower()))
        if author_id:
            query = query.where(Work.author_id == author_id)
        order: list = [Work.published_at.desc(), Work.id]
        if sort == "popular":
            likes = select(func.count()).select_from(Like).where(Like.work_id == Work.id).scalar_subquery()
            order = [likes.desc(), Work.view_count.desc(), *order]
        if q:
            query, relevance = self._matching(query, q)
            if sort == "relevance":
                order = [relevance.desc(), *order]
        return self._page(query, order, limit, offset)

    @staticmethod
    def _matching(query: Select, q: str):
        prefix = prefix_query(q)
        if not prefix:
            return query.where(literal(False)), literal(0)
        ts = func.to_tsquery("simple", prefix)
        # Book text lives in chapters, author names in profiles.
        in_chapters = select(Chapter.work_id).where(
            Chapter.status == ChapterStatus.PUBLISHED,
            Chapter.search.op("@@")(ts),
        )
        by_author = Work.author_id.in_(
            select(Profile.user_id).where(or_(Profile.alias.ilike(f"%{q}%"), Profile.name.ilike(f"%{q}%")))
        )
        similar = func.word_similarity(q, Work.title)
        found = or_(Work.search.op("@@")(ts), similar > 0.5, by_author, Work.id.in_(in_chapters))
        relevance = func.ts_rank(Work.search, ts) + similar + case((by_author, 0.3), else_=0.0)
        return query.where(found), relevance

    def managed(
        self,
        *,
        q: str = "",
        status: Sequence[str] = (),
        direction: str | None = None,
        format: str | None = None,
        author_id: uuid.UUID | None = None,
        featured: bool | None = None,
        sort: str = "updated",
        limit: int,
        offset: int,
    ) -> tuple[list[Work], int]:
        """Works of any status, for authors' and editors' workspaces."""
        query = select(Work).join(Profile, Profile.user_id == Work.author_id)
        if q:
            query = query.where(or_(Work.title.ilike(f"%{q}%"), Profile.alias.ilike(f"%{q}%")))
        if status:
            query = query.where(Work.status.in_(status))
        if direction:
            query = query.where(Work.direction_id == direction)
        if format:
            query = query.where(Work.format == format)
        if author_id:
            query = query.where(Work.author_id == author_id)
        if featured is not None:
            query = query.where(Work.featured_at.is_not(None) if featured else Work.featured_at.is_(None))
        order = {
            "updated": Work.updated_at.desc(),
            "newest": Work.created_at.desc(),
            "submitted": Work.submitted_at.asc().nulls_last(),
            "published": Work.published_at.desc().nulls_last(),
            "scheduled": Work.scheduled_for.asc().nulls_last(),
            "title": Work.title.asc(),
            "views": Work.view_count.desc(),
        }[sort]
        return self._page(query, [order, Work.id], limit, offset)

    def _page(self, query: Select, order: list, limit: int, offset: int) -> tuple[list[Work], int]:
        total = (
            self.db.scalar(select(func.count()).select_from(query.with_only_columns(Work.id).subquery())) or 0
        )
        return list(self.db.scalars(query.order_by(*order).limit(limit).offset(offset)).unique()), total

    def featured(self, limit: int) -> list[Work]:
        query = self.public().where(Work.featured_at.is_not(None)).order_by(Work.featured_at.desc())
        return list(self.db.scalars(query.limit(limit)).unique())

    def related(self, work: Work, limit: int = 3) -> list[Work]:
        """Nearest by shared tags, then genre, direction and author."""
        shared_tags = (
            select(func.count())
            .select_from(WorkTag)
            .where(WorkTag.work_id == Work.id, WorkTag.tag_id.in_([t.id for t in work.tags]))
            .scalar_subquery()
        )
        same_direction = Work.direction_id == work.direction_id
        score = (
            shared_tags * 3
            + case((and_(same_direction, Work.genre_id == work.genre_id), 2), else_=0)
            + case((same_direction, 1), else_=0)
            + case((Work.author_id == work.author_id, 1), else_=0)
        )
        query = self.public().where(Work.id != work.id, score > 0)
        rows = self.db.scalars(query.order_by(score.desc(), Work.published_at.desc()).limit(limit))
        return list(rows.unique())

    def due(self, now: datetime) -> list[uuid.UUID]:
        return list(
            self.db.scalars(
                select(Work.id).where(Work.status == WorkStatus.SCHEDULED, Work.scheduled_for <= now)
            )
        )

    def sitemap(self) -> list[tuple[str, datetime]]:
        query = select(Work.slug, Work.updated_at).where(self.public_filter())
        rows = self.db.execute(query.order_by(Work.published_at.desc()).limit(45000))
        return [(slug, updated) for slug, updated in rows]

    # Counts and the reader's own marks

    def counts(self, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, tuple[int, int]]:
        """Likes and visible comments per work."""
        if not ids:
            return {}

        def grouped(model, *where) -> dict[uuid.UUID, int]:
            query = select(model.work_id, func.count()).where(model.work_id.in_(ids), *where)
            return {work_id: n for work_id, n in self.db.execute(query.group_by(model.work_id))}

        likes, comments = grouped(Like), grouped(Comment, Comment.deleted_at.is_(None))
        return {i: (likes.get(i, 0), comments.get(i, 0)) for i in ids}

    def reader_state(self, work: Work, user_id: uuid.UUID) -> dict:
        def has(model, *where) -> bool:
            return self.db.scalar(select(literal(1)).select_from(model).where(*where)) is not None

        return {
            "liked": has(Like, Like.work_id == work.id, Like.user_id == user_id),
            "bookmarked": has(Bookmark, Bookmark.work_id == work.id, Bookmark.user_id == user_id),
            "following": has(Follow, Follow.author_id == work.author_id, Follow.follower_id == user_id),
            "progress": self.db.get(ReadingProgress, (user_id, work.id)),
        }

    # Chapters

    def chapter(self, work_id: uuid.UUID, position: int) -> Chapter | None:
        query = select(Chapter).where(
            Chapter.work_id == work_id,
            Chapter.position == position,
            Chapter.status == ChapterStatus.PUBLISHED,
        )
        return self.db.scalar(query.options(undefer(Chapter.body)))

    def chapter_by_id(self, chapter_id: uuid.UUID) -> Chapter | None:
        return self.db.scalar(select(Chapter).where(Chapter.id == chapter_id).options(undefer(Chapter.body)))

    # Taxonomy

    def tags_by_name(self, names: Sequence[str]) -> list[Tag]:
        existing = {t.name: t for t in self.db.scalars(select(Tag).where(Tag.name.in_(names)))}
        for name in names:
            if name not in existing:
                existing[name] = Tag(id=uuid.uuid4(), name=name)
                self.db.add(existing[name])
        return [existing[n] for n in names]

    def tags(self, q: str, limit: int, public_only: bool) -> list[tuple[Tag, int]]:
        n = func.count(WorkTag.work_id)
        query = select(Tag, n).outerjoin(WorkTag, WorkTag.tag_id == Tag.id)
        if public_only:
            query = query.join(Work, Work.id == WorkTag.work_id).where(self.public_filter())
        if q:
            query = query.where(Tag.name.ilike(f"%{q}%"))
        rows = self.db.execute(query.group_by(Tag.id).order_by(n.desc(), Tag.name).limit(limit))
        return [(tag, count) for tag, count in rows]

    def directions(self) -> list[Direction]:
        return list(self.db.scalars(select(Direction).order_by(Direction.position, Direction.id)))

    def direction_counts(self, public_only: bool = True) -> dict[str, int]:
        query = select(Work.direction_id, func.count()).group_by(Work.direction_id)
        if public_only:
            query = query.where(self.public_filter())
        return {direction: n for direction, n in self.db.execute(query) if direction}

    def genre(self, direction_id: str, genre_id: str) -> Genre | None:
        return self.db.get(Genre, (direction_id, genre_id))

    def delete_unused_tags(self) -> int:
        return self.db.execute(delete(Tag).where(Tag.id.not_in(select(WorkTag.tag_id)))).rowcount

    # History and views

    def history(self, work_id: uuid.UUID) -> list[WorkEvent]:
        query = select(WorkEvent).where(WorkEvent.work_id == work_id)
        return list(self.db.scalars(query.order_by(WorkEvent.created_at.desc())).unique())

    def add_views(self, work_id: uuid.UUID, views: int) -> bool:
        # `updated_at` is for edits; counting a view is not one.
        values = {"view_count": Work.view_count + views, "updated_at": Work.updated_at}
        return self.db.execute(update(Work).where(Work.id == work_id).values(values)).rowcount > 0

    # Authors

    def authors(
        self, q: str, direction: str | None, limit: int, offset: int
    ) -> tuple[list[tuple[Profile, int]], int]:
        """Open profiles with at least one published work."""
        counted = (
            select(Work.author_id, func.count().label("n"))
            .where(self.public_filter())
            .group_by(Work.author_id)
            .subquery()
        )
        query = select(Profile, counted.c.n).join(counted, counted.c.author_id == Profile.user_id)
        if q:
            query = query.where(or_(Profile.alias.ilike(f"%{q}%"), Profile.name.ilike(f"%{q}%")))
        if direction:
            query = query.where(Profile.directions.any(direction))
        total = self.db.scalar(
            select(func.count()).select_from(query.with_only_columns(Profile.user_id).subquery())
        )
        rows = self.db.execute(query.order_by(counted.c.n.desc(), Profile.alias).limit(limit).offset(offset))
        return [(p, n) for p, n in rows.unique()], total or 0

    def public_author(self, slug: str) -> Profile | None:
        return self.db.scalar(
            select(Profile)
            .join(User)
            .where(Profile.slug == slug, Profile.is_public, User.status == UserStatus.ACTIVE)
        )
