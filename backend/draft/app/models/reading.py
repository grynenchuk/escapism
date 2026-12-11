import uuid

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.domain.enums import ReportStatus
from app.models.base import Base, CreatedAt, Moment, Pk, Str, Timestamped
from app.models.users import Profile


def user_key(**kw) -> Mapped[uuid.UUID]:
    return mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, **kw)


def work_key(**kw) -> Mapped[uuid.UUID]:
    return mapped_column(ForeignKey("works.id", ondelete="CASCADE"), primary_key=True, **kw)


class Like(Base):
    __tablename__ = "likes"
    work_id: Mapped[uuid.UUID] = work_key()
    user_id: Mapped[uuid.UUID] = user_key(index=True)
    created_at: Mapped[CreatedAt]


class Bookmark(Base):
    __tablename__ = "bookmarks"
    user_id: Mapped[uuid.UUID] = user_key()
    work_id: Mapped[uuid.UUID] = work_key(index=True)
    created_at: Mapped[CreatedAt]


class Follow(Base):
    __tablename__ = "follows"
    follower_id: Mapped[uuid.UUID] = user_key()
    author_id: Mapped[uuid.UUID] = user_key(index=True)
    created_at: Mapped[CreatedAt]
    __table_args__ = (CheckConstraint("follower_id <> author_id", name="not_self"),)


class ReadingProgress(Base):
    """One row per reader and work: the reading history and the place to continue from."""

    __tablename__ = "reading_progress"
    user_id: Mapped[uuid.UUID] = user_key()
    work_id: Mapped[uuid.UUID] = work_key(index=True)
    chapter_position: Mapped[int | None]
    percent: Mapped[int] = mapped_column(default=0, server_default="0")
    finished: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    first_read_at: Mapped[CreatedAt]
    updated_at: Mapped[CreatedAt]
    __table_args__ = (CheckConstraint("percent between 0 and 100", name="percent"),)


class Collection(Timestamped, Base):
    __tablename__ = "collections"
    id: Mapped[Pk]
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(String(500), default="", server_default="")


class CollectionItem(Base):
    __tablename__ = "collection_items"
    collection_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("collections.id", ondelete="CASCADE"), primary_key=True
    )
    work_id: Mapped[uuid.UUID] = work_key(index=True)
    created_at: Mapped[CreatedAt]


class Comment(Base):
    __tablename__ = "comments"
    id: Mapped[Pk]
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("comments.id", ondelete="CASCADE"), index=True
    )
    body: Mapped[Str]
    quote: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[CreatedAt]
    edited_at: Mapped[Moment | None]
    deleted_at: Mapped[Moment | None]

    author: Mapped[Profile] = relationship(
        primaryjoin="foreign(Comment.user_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    __table_args__ = (Index("ix_comments_work_id_created_at", "work_id", "created_at"),)


class CommentReport(Base):
    __tablename__ = "comment_reports"
    id: Mapped[Pk]
    comment_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("comments.id", ondelete="CASCADE"))
    reporter_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    reason: Mapped[str] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(12), default=ReportStatus.OPEN, server_default="open")
    resolved_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    resolved_at: Mapped[Moment | None]
    created_at: Mapped[CreatedAt]

    comment: Mapped[Comment] = relationship(lazy="joined")
    reporter: Mapped[Profile] = relationship(
        primaryjoin="foreign(CommentReport.reporter_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    __table_args__ = (
        Index("uq_comment_reports_once", "comment_id", "reporter_id", unique=True),
        Index("ix_comment_reports_status", "status", "created_at"),
    )


class CommentBlock(Base):
    """An author stops a reader from commenting on their works."""

    __tablename__ = "comment_blocks"
    owner_id: Mapped[uuid.UUID] = user_key()
    blocked_id: Mapped[uuid.UUID] = user_key(index=True)
