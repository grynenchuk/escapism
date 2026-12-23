"""What the home page puts forward: the work of each day and week, and the editors' own word on a work."""

import uuid
from datetime import date, datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, Date, DateTime, Float, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base, one_of


class PickKind(StrEnum):
    DAY = "day"
    WEEK = "week"


class PickSource(StrEnum):
    READERS = "readers"  # the readers' votes decided
    EDITOR = "editor"


class MarkKind(StrEnum):
    CHOSEN = "chosen"  # «Вибір редакції»
    EXCLUDED = "excluded"  # never put forward by itself


class ShowcasePick(Base):
    """A decided day or week. Without a work: nobody had enough votes. Its existence is what stops the
    period being decided twice. The title and the author's name are copied, so the history
    outlives the work."""

    __tablename__ = "showcase_picks"

    kind: Mapped[str] = mapped_column(String(8), primary_key=True)
    # The day itself, or the Monday of the week, in Kyiv.
    starts: Mapped[date] = mapped_column(Date, primary_key=True)
    work_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("works.id", ondelete="SET NULL"))
    work_title: Mapped[str] = mapped_column(String(180), default="", server_default="")
    author: Mapped[str] = mapped_column(String(180), default="", server_default="")
    source: Mapped[str] = mapped_column(String(10))
    # An editor's choice only: who made it and why.
    chosen_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reason: Mapped[str] = mapped_column(String(500), default="", server_default="")
    # What the readers' choice rested on: people who responded, and how many of them did each thing.
    people: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    likes: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    comments: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    saves: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    reposts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    score: Mapped[float] = mapped_column(Float, default=0, server_default="0")
    decided_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(one_of("kind", PickKind), name="kind"),
        CheckConstraint(one_of("source", PickSource), name="source"),
        # A work is the work of a day once, and of a week once.
        Index("uq_showcase_picks_work", "work_id", "kind", unique=True),
        Index("ix_showcase_picks_chosen_by", "chosen_by"),
    )


class ShowcaseMark(Base):
    __tablename__ = "showcase_marks"

    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(10))
    reason: Mapped[str] = mapped_column(String(500))
    marked_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(one_of("kind", MarkKind), name="kind"),
        Index("ix_showcase_marks_marked_by", "marked_by"),
    )
