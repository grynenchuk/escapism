import uuid

from sqlalchemy import (
    CheckConstraint,
    Computed,
    Date,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.domain.enums import ChapterStatus, WorkStatus
from app.models.base import Base, CreatedAt, Moment, Pk, Str, Timestamped


class Direction(Base):
    __tablename__ = "directions"

    id: Mapped[str] = mapped_column(String(30), primary_key=True)
    label: Mapped[str] = mapped_column(String(80))
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

    genres: Mapped[list["Genre"]] = relationship(
        order_by="Genre.position", cascade="all, delete-orphan", lazy="selectin"
    )


class Genre(Base):
    __tablename__ = "genres"

    direction_id: Mapped[str] = mapped_column(
        ForeignKey("directions.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    label: Mapped[str] = mapped_column(String(80))
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class Tag(Base):
    __tablename__ = "tags"

    id: Mapped[Pk]
    name: Mapped[str] = mapped_column(String(40), unique=True)  # stored lower-case


class WorkTag(Base):
    __tablename__ = "work_tags"

    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), primary_key=True)
    tag_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class Work(Timestamped, Base):
    __tablename__ = "works"

    id: Mapped[Pk]
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    format: Mapped[str] = mapped_column(String(10))
    slug: Mapped[str] = mapped_column(String(110), unique=True)
    title: Mapped[str] = mapped_column(String(180))
    title_generated: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    summary: Mapped[Str] = mapped_column(default="", server_default="")
    body: Mapped[Str] = mapped_column(Text, deferred=True, default="", server_default="")  # sanitized HTML
    body_text: Mapped[Str] = mapped_column(Text, deferred=True, default="", server_default="")
    excerpt: Mapped[Str] = mapped_column(default="", server_default="")
    direction_id: Mapped[str | None] = mapped_column(ForeignKey("directions.id", ondelete="SET NULL"))
    genre_id: Mapped[str | None] = mapped_column(String(40))
    cover_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id", ondelete="SET NULL"))

    status: Mapped[str] = mapped_column(String(20), default=WorkStatus.DRAFT, server_default="draft")
    reviewer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    submitted_at: Mapped[Moment | None]
    scheduled_for: Mapped[Moment | None]
    published_at: Mapped[Moment | None]
    featured_at: Mapped[Moment | None]

    word_count: Mapped[int] = mapped_column(default=0, server_default="0")
    view_count: Mapped[int] = mapped_column(default=0, server_default="0")
    # Columns of the legacy row that have no counterpart here: ISBN, publisher, links, attachments.
    legacy_meta: Mapped[dict | None] = mapped_column(JSONB, deferred=True)

    search: Mapped[str] = mapped_column(
        TSVECTOR,
        Computed(
            "setweight(to_tsvector('simple', title), 'A') || "
            "setweight(to_tsvector('simple', summary), 'B') || "
            "setweight(to_tsvector('simple', left(body_text, 200000)), 'C')",
            persisted=True,
        ),
        deferred=True,
    )

    author: Mapped["Profile"] = relationship(  # noqa: F821
        primaryjoin="foreign(Work.author_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    cover: Mapped["Media | None"] = relationship(lazy="joined")  # noqa: F821
    tags: Mapped[list[Tag]] = relationship(secondary=WorkTag.__table__, order_by=Tag.name, lazy="selectin")
    chapters: Mapped[list["Chapter"]] = relationship(
        back_populates="work", order_by="Chapter.position", cascade="all, delete-orphan"
    )

    __table_args__ = (
        Index("ix_works_feed", "status", text("published_at desc")),
        Index("ix_works_search", "search", postgresql_using="gin"),
        Index(
            "ix_works_title_trgm", "title", postgresql_using="gin", postgresql_ops={"title": "gin_trgm_ops"}
        ),
        Index("ix_works_due", "scheduled_for", postgresql_where=text("status = 'scheduled'")),
        CheckConstraint("format in ('post','article','book')", name="format"),
        CheckConstraint("status <> 'scheduled' or scheduled_for is not null", name="scheduled_has_date"),
        CheckConstraint("status <> 'published' or published_at is not null", name="published_has_date"),
    )


class Chapter(Timestamped, Base):
    __tablename__ = "chapters"

    id: Mapped[Pk]
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"))
    position: Mapped[int]
    title: Mapped[str] = mapped_column(String(180), default="", server_default="")
    body: Mapped[Str] = mapped_column(Text, deferred=True, default="", server_default="")
    body_text: Mapped[Str] = mapped_column(Text, deferred=True, default="", server_default="")
    word_count: Mapped[int] = mapped_column(default=0, server_default="0")
    status: Mapped[str] = mapped_column(String(10), default=ChapterStatus.DRAFT, server_default="draft")

    search: Mapped[str] = mapped_column(
        TSVECTOR,
        Computed("to_tsvector('simple', title || ' ' || left(body_text, 200000))", persisted=True),
        deferred=True,
    )

    work: Mapped[Work] = relationship(back_populates="chapters")

    __table_args__ = (
        UniqueConstraint("work_id", "position", deferrable=True, initially="DEFERRED"),
        Index("ix_chapters_search", "search", postgresql_using="gin"),
    )


class WorkEvent(Base):
    """History of a work: status changes and the editor's feedback."""

    __tablename__ = "work_events"

    id: Mapped[Pk]
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), index=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    from_status: Mapped[str | None] = mapped_column(String(20))
    to_status: Mapped[str] = mapped_column(String(20))
    message: Mapped[Str] = mapped_column(default="", server_default="")
    created_at: Mapped[CreatedAt]

    actor: Mapped["Profile | None"] = relationship(  # noqa: F821
        primaryjoin="foreign(WorkEvent.actor_id) == Profile.user_id", viewonly=True, lazy="joined"
    )


class WorkDailyViews(Base):
    __tablename__ = "work_daily_views"

    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[object] = mapped_column(Date, primary_key=True)
    views: Mapped[int] = mapped_column(default=0, server_default="0")
