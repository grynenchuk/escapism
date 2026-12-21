"""Contests, their entries, ballots and awards."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of
from app.modules.users.models import Profile


class ContestStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    CANCELLED = "cancelled"


class EntryStatus(StrEnum):
    ACTIVE = "active"
    REMOVED = "removed"  # by the curator, with a reason


class Contest(Base):
    __tablename__ = "contests"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    title: Mapped[str] = mapped_column(String(180))
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    curator_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(10), default=ContestStatus.DRAFT, server_default="draft")
    submissions_open_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    submissions_close_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    voting_close_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    points_first: Mapped[int] = mapped_column(Integer, default=3, server_default="3")
    points_second: Mapped[int] = mapped_column(Integer, default=2, server_default="2")
    points_third: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    max_entries_per_author: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    max_participants: Mapped[int | None] = mapped_column(Integer)
    # When the awards were given out. Set once.
    results_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    curator: Mapped[Profile] = relationship(
        primaryjoin="foreign(Contest.curator_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )

    __table_args__ = (
        CheckConstraint(one_of("status", ContestStatus), name="status"),
        CheckConstraint(
            "points_first > points_second and points_second > points_third and points_third > 0",
            name="points",
        ),
        CheckConstraint("max_entries_per_author between 1 and 3", name="max_entries"),
        CheckConstraint("max_participants > 0", name="max_participants"),
        CheckConstraint("submissions_close_at > submissions_open_at", name="submissions_window"),
        CheckConstraint("voting_close_at > submissions_close_at", name="voting_window"),
        CheckConstraint(
            "status = 'draft' or (submissions_open_at is not null and submissions_close_at is not null "
            "and voting_close_at is not null)",
            name="published_has_dates",
        ),
        Index("ix_contests_status_voting", "status", "voting_close_at"),
    )


class ContestEntry(Base):
    __tablename__ = "contest_entries"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contest_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("contests.id", ondelete="CASCADE"), index=True)
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(180))
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(10), default=EntryStatus.ACTIVE, server_default="active")
    removed_reason: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    author: Mapped[Profile] = relationship(
        primaryjoin="foreign(ContestEntry.author_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )

    __table_args__ = (CheckConstraint(one_of("status", EntryStatus), name="status"),)


class ContestBallot(Base):
    """One per person and contest, final. Points are counted from the three columns, never stored."""

    __tablename__ = "contest_ballots"

    contest_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contests.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    first_entry_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("contest_entries.id", ondelete="SET NULL"), index=True
    )
    second_entry_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("contest_entries.id", ondelete="SET NULL"), index=True
    )
    third_entry_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("contest_entries.id", ondelete="SET NULL"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(
            "first_entry_id <> second_entry_id and first_entry_id <> third_entry_id "
            "and second_entry_id <> third_entry_id",
            name="different_entries",
        ),
        Index("ix_contest_ballots_user_id", "user_id"),
    )


class ContestAward(Base):
    """A prize place in a profile. It keeps the titles, so it outlives the contest."""

    __tablename__ = "contest_awards"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contest_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("contests.id", ondelete="SET NULL"))
    contest_title: Mapped[str] = mapped_column(String(180))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    entry_title: Mapped[str] = mapped_column(String(180))
    place: Mapped[int] = mapped_column(Integer)
    points: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("contest_id", "user_id", "entry_title"),
        CheckConstraint("place between 1 and 3", name="place"),
    )
