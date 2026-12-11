import uuid
from collections.abc import Sequence

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.domain.enums import ReportStatus
from app.models import (
    Bookmark,
    Collection,
    CollectionItem,
    Comment,
    CommentBlock,
    CommentReport,
    Follow,
    Profile,
    ReadingProgress,
    Work,
)  # fmt: skip
from app.repositories.works import WorkRepository


class ReadingRepository:
    def __init__(self, db: Session):
        self.db = db

    def set_membership(self, model, on: bool, **keys) -> bool:
        """Likes, bookmarks, follows, blocks: turning on twice or off twice is harmless. Returns True when
        something changed."""
        if on:
            return self.db.execute(insert(model).values(**keys).on_conflict_do_nothing()).rowcount > 0
        where = [getattr(model, name) == value for name, value in keys.items()]
        return self.db.execute(delete(model).where(*where)).rowcount > 0

    def count(self, model, **keys) -> int:
        return self.db.scalar(select(func.count()).select_from(model).filter_by(**keys)) or 0

    def follower_ids(self, author_id: uuid.UUID) -> list[uuid.UUID]:
        return list(self.db.scalars(select(Follow.follower_id).where(Follow.author_id == author_id)))

    def followed_authors(self, user_id: uuid.UUID) -> list[Profile]:
        query = (
            select(Profile)
            .join(Follow, Follow.author_id == Profile.user_id)
            .where(Follow.follower_id == user_id, Profile.is_public)
            .order_by(Profile.alias)
        )
        return list(self.db.scalars(query).unique())

    def bookmarks(self, user_id: uuid.UUID, limit: int, offset: int) -> tuple[list[Work], int]:
        return self._works(Bookmark, Bookmark.user_id == user_id, limit, offset)

    def collection_works(self, collection_id: uuid.UUID, limit: int, offset: int) -> tuple[list[Work], int]:
        return self._works(CollectionItem, CollectionItem.collection_id == collection_id, limit, offset)

    def _works(self, link, where, limit: int, offset: int) -> tuple[list[Work], int]:
        query = select(Work).join(link, link.work_id == Work.id).where(where, WorkRepository.public_filter())
        rows = self.db.scalars(query.order_by(link.created_at.desc(), Work.id).limit(limit).offset(offset))
        return list(rows.unique()), self._total(query, Work.id)

    def _total(self, query, key) -> int:
        return self.db.scalar(select(func.count()).select_from(query.with_only_columns(key).subquery())) or 0

    def history(
        self, user_id: uuid.UUID, unfinished: bool, limit: int, offset: int
    ) -> tuple[list[tuple[Work, ReadingProgress]], int]:
        query = (
            select(Work, ReadingProgress)
            .join(ReadingProgress, ReadingProgress.work_id == Work.id)
            .where(ReadingProgress.user_id == user_id, WorkRepository.public_filter())
        )
        if unfinished:
            query = query.where(ReadingProgress.finished.is_(False), ReadingProgress.percent > 0)
        rows = self.db.execute(query.order_by(ReadingProgress.updated_at.desc()).limit(limit).offset(offset))
        return [(w, p) for w, p in rows.unique()], self._total(query, Work.id)

    def save_progress(self, values: dict) -> bool:
        """Newest timestamp wins, so an old device cannot overwrite a newer position (legacy rule)."""
        query = insert(ReadingProgress).values(**values)
        changed = {k: query.excluded[k] for k in ("chapter_position", "percent", "updated_at")}
        query = query.on_conflict_do_update(
            index_elements=["user_id", "work_id"],
            set_={**changed, "finished": ReadingProgress.finished | query.excluded.finished},
            where=ReadingProgress.updated_at <= query.excluded.updated_at,
        )
        return self.db.execute(query).rowcount > 0

    # Collections

    def collections(self, owner_id: uuid.UUID) -> list[tuple[Collection, int]]:
        n = (
            select(func.count())
            .select_from(CollectionItem)
            .join(Work, Work.id == CollectionItem.work_id)
            .where(CollectionItem.collection_id == Collection.id, WorkRepository.public_filter())
            .scalar_subquery()
        )
        rows = self.db.execute(
            select(Collection, n)
            .where(Collection.owner_id == owner_id)
            .order_by(Collection.updated_at.desc())
        )
        return [(c, count) for c, count in rows]

    def collections_containing(self, owner_id: uuid.UUID, work_id: uuid.UUID) -> list[uuid.UUID]:
        return list(
            self.db.scalars(
                select(CollectionItem.collection_id)
                .join(Collection)
                .where(Collection.owner_id == owner_id, CollectionItem.work_id == work_id)
            )
        )

    # Comments

    def comments(
        self, work_id: uuid.UUID, limit: int, offset: int
    ) -> tuple[list[Comment], list[Comment], int]:
        """A page of threads, and every reply in them."""
        roots = select(Comment).where(Comment.work_id == work_id, Comment.parent_id.is_(None))
        page = list(
            self.db.scalars(
                roots.order_by(Comment.created_at.desc(), Comment.id).limit(limit).offset(offset)
            ).unique()
        )
        replies: Sequence[Comment] = []
        if page:
            replies = (
                self.db.scalars(
                    select(Comment)
                    .where(Comment.parent_id.in_([c.id for c in page]))
                    .order_by(Comment.created_at, Comment.id)
                )
                .unique()
                .all()
            )
        return page, list(replies), self._total(roots, Comment.id)

    def is_blocked(self, owner_id: uuid.UUID, user_id: uuid.UUID) -> bool:
        return self.count(CommentBlock, owner_id=owner_id, blocked_id=user_id) > 0

    def blocked_profiles(self, owner_id: uuid.UUID) -> list[Profile]:
        return list(
            self.db.scalars(
                select(Profile)
                .join(CommentBlock, CommentBlock.blocked_id == Profile.user_id)
                .where(CommentBlock.owner_id == owner_id)
                .order_by(Profile.alias)
            ).unique()
        )

    def reports(self, status: str, limit: int, offset: int) -> tuple[list[tuple[CommentReport, Work]], int]:
        query = (
            select(CommentReport, Work)
            .join(Comment, Comment.id == CommentReport.comment_id)
            .join(Work, Work.id == Comment.work_id)
            .where(CommentReport.status == status)
        )
        rows = self.db.execute(query.order_by(CommentReport.created_at).limit(limit).offset(offset))
        return [(r, w) for r, w in rows.unique()], self._total(query, CommentReport.id)

    def recent_comments(self, q: str, limit: int, offset: int) -> tuple[list[tuple[Comment, Work]], int]:
        query = select(Comment, Work).join(Work, Work.id == Comment.work_id)
        if q:
            query = query.where(Comment.body.ilike(f"%{q}%"))
        rows = self.db.execute(query.order_by(Comment.created_at.desc()).limit(limit).offset(offset))
        return [(c, w) for c, w in rows.unique()], self._total(query, Comment.id)

    def open_reports(self) -> int:
        return self.count(CommentReport, status=ReportStatus.OPEN)

    def open_reports_on(self, comment_id: uuid.UUID) -> list[CommentReport]:
        query = select(CommentReport).where(
            CommentReport.comment_id == comment_id, CommentReport.status == ReportStatus.OPEN
        )
        return list(self.db.scalars(query).unique())
