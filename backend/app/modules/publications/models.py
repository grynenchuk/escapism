"""The catalogue and the text people come to read."""

import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Computed,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of
from app.modules.users.models import Profile

# A work may be left unnamed: readers see its first line, and these words only while nothing is written.
UNTITLED = "Без назви"


class WorkFormat(StrEnum):
    POST = "post"
    ARTICLE = "article"
    BOOK = "book"


class WorkStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"


class ChapterStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[str] = mapped_column(String(90), primary_key=True)
    parent_id: Mapped[str | None] = mapped_column(
        ForeignKey("categories.id", ondelete="RESTRICT"), index=True
    )
    slug: Mapped[str] = mapped_column(String(90), unique=True)
    label: Mapped[str] = mapped_column(String(100))
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    seo_title: Mapped[str] = mapped_column(String(180), default="", server_default="")
    seo_description: Mapped[str] = mapped_column(String(320), default="", server_default="")

    parent: Mapped["Category | None"] = relationship(remote_side="Category.id", back_populates="children")
    children: Mapped[list["Category"]] = relationship(back_populates="parent", order_by="Category.position")


class Tag(Base):
    __tablename__ = "tags"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(40), unique=True)


class WorkTag(Base):
    __tablename__ = "work_tags"

    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), primary_key=True)
    tag_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True)
    __table_args__ = (Index("ix_work_tags_tag_id", "tag_id"),)


class Work(Base):
    __tablename__ = "works"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category_id: Mapped[str | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), index=True
    )
    format: Mapped[str] = mapped_column(String(10), default=WorkFormat.POST, server_default="post")
    status: Mapped[str] = mapped_column(String(12), default=WorkStatus.DRAFT, server_default="draft")
    slug: Mapped[str] = mapped_column(String(110), unique=True)
    title: Mapped[str] = mapped_column(String(180))
    # The author gave no name: `title` is then the first line and follows the text.
    unnamed: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    summary: Mapped[str] = mapped_column(String(800), default="", server_default="")
    body: Mapped[str] = mapped_column(Text, default="", server_default="")
    excerpt: Mapped[str] = mapped_column(String(240), default="", server_default="")
    # The file name of the cover picture, if there is one.
    cover: Mapped[str | None] = mapped_column(String(40))
    # The author's own reading of it: how long it is, how loud and what it is called, see VoiceOut.
    voice_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"), index=True)
    voice: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default=text("'{}'"))
    # The line around the text: a free one, or a look of the shop, see WorkFrame.
    frame: Mapped[str] = mapped_column(String(10), default="", server_default="")
    # Where the block of text stands, and how the lines within it: left, center or right; empty leaves
    # it to the page.
    align: Mapped[str] = mapped_column(String(6), default="", server_default="")
    line_align: Mapped[str] = mapped_column(String(6), default="", server_default="")
    # What response the author hopes for; empty when they did not say.
    feedback_wanted: Mapped[str] = mapped_column(String(12), default="", server_default="")
    # A book's publisher, ISBN and where to get it; see schemas.Edition.
    edition: Mapped[dict[str, str]] = mapped_column(JSONB, default=dict, server_default=text("'{}'"))
    word_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    view_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # When the author pinned it to the top of their page.
    pinned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Taken out of public view by the administration, whatever the status. Only it brings the work back.
    hidden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    hidden_reason: Mapped[str | None] = mapped_column(String(500))
    hidden_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    search: Mapped[str] = mapped_column(
        TSVECTOR,
        Computed(
            "setweight(to_tsvector('simple', title), 'A') || "
            "setweight(to_tsvector('simple', summary), 'B') || "
            "setweight(to_tsvector('simple', left(body, 200000)), 'C')",
            persisted=True,
        ),
        deferred=True,
    )

    author: Mapped[Profile] = relationship(
        primaryjoin="foreign(Work.author_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    category: Mapped[Category | None] = relationship(lazy="joined")
    tags: Mapped[list[Tag]] = relationship(secondary=WorkTag.__table__, order_by=Tag.name, lazy="selectin")
    chapters: Mapped[list["Chapter"]] = relationship(
        back_populates="work", order_by="Chapter.position", cascade="all, delete-orphan"
    )
    versions: Mapped[list["WorkVersion"]] = relationship(
        back_populates="work", order_by="WorkVersion.number.desc()", cascade="all, delete-orphan"
    )

    __table_args__ = (
        CheckConstraint(one_of("format", WorkFormat), name="format"),
        CheckConstraint(one_of("status", WorkStatus), name="status"),
        CheckConstraint("status <> 'published' or published_at is not null", name="published_has_date"),
        CheckConstraint(
            "feedback_wanted in ('', 'critique', 'support', 'ideas', 'inspiration')", name="feedback_wanted"
        ),
        Index("ix_works_public_feed", "status", text("published_at desc")),
        Index("ix_works_search", "search", postgresql_using="gin"),
    )


class Chapter(Base):
    __tablename__ = "chapters"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(180), default="", server_default="")
    body: Mapped[str] = mapped_column(Text, default="", server_default="")
    word_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    status: Mapped[str] = mapped_column(String(10), default=ChapterStatus.DRAFT, server_default="draft")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    work: Mapped[Work] = relationship(back_populates="chapters")
    __table_args__ = (
        UniqueConstraint("work_id", "position", deferrable=True, initially="DEFERRED"),
        CheckConstraint(one_of("status", ChapterStatus), name="status"),
    )


class WorkVersion(Base):
    __tablename__ = "work_versions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), index=True)
    number: Mapped[int] = mapped_column(Integer)
    editor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(180))
    summary: Mapped[str] = mapped_column(String(800), default="", server_default="")
    body: Mapped[str] = mapped_column(Text, default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    work: Mapped[Work] = relationship(back_populates="versions")
    __table_args__ = (UniqueConstraint("work_id", "number"),)


class BookCharacter(Base):
    """A card of one hero of a book. Private to the author: readers never see it."""

    __tablename__ = "book_characters"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(120), default="", server_default="")
    kind: Mapped[str] = mapped_column(String(60), default="", server_default="")
    color: Mapped[str] = mapped_column(String(7), default="#8b2938", server_default="#8b2938")
    description: Mapped[str] = mapped_column(String(3000), default="", server_default="")
    arc: Mapped[str] = mapped_column(String(3000), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (CheckConstraint("char_length(name) >= 1", name="name_length"),)


class CharacterLink(Base):
    """What one character is to another. It has a direction: «донька» is not the same both ways."""

    __tablename__ = "character_links"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), index=True)
    from_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("book_characters.id", ondelete="CASCADE"))
    to_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("book_characters.id", ondelete="CASCADE"), index=True)
    relation: Mapped[str] = mapped_column(String(120))

    __table_args__ = (
        UniqueConstraint("from_id", "to_id", "relation"),
        CheckConstraint("from_id <> to_id", name="two_people"),
    )


class OutlineKind(StrEnum):
    PART = "part"
    CHAPTER = "chapter"
    SUBCHAPTER = "subchapter"


class OutlineNode(Base):
    """One point of a book's plot map, kept apart from the chapters' text. Only the author sees it."""

    __tablename__ = "outline_nodes"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), index=True)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("outline_nodes.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(20))
    title: Mapped[str] = mapped_column(String(180))
    summary: Mapped[str] = mapped_column(String(3000), default="", server_default="")
    position: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint("char_length(title) >= 1", name="title_length"),
        CheckConstraint(one_of("kind", OutlineKind), name="known_kind"),
    )


class Note(Base):
    """A page of an author's notebook: an idea, a quote, a fragment. Nobody else ever sees it."""

    __tablename__ = "notes"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(180))
    body: Mapped[str] = mapped_column(Text, default="", server_default="")
    folder: Mapped[str] = mapped_column(String(60), default="", server_default="")
    pinned: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (CheckConstraint("char_length(title) >= 1", name="title_length"),)


class WorkLike(Base):
    __tablename__ = "work_likes"

    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (Index("ix_work_likes_user_id", "user_id"),)


class TinderLike(Base):
    """A like given in the Literary Tinder, counted towards its reward. It stays when the like is taken back
    or the work is deleted, so one text counts once."""

    __tablename__ = "tinder_likes"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    work_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class WorkSave(Base):
    __tablename__ = "work_saves"

    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (Index("ix_work_saves_user_id", "user_id"),)


class WorkRepost(Base):
    """Someone else's work a person shares on their own page. Unlike the other marks, it is public."""

    __tablename__ = "work_reposts"

    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (Index("ix_work_reposts_user_created", "user_id", "created_at"),)
