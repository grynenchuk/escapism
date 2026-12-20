"""Contests: published works are entered until a deadline, then the organisers name the places."""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, SmallInteger, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base
from app.modules.publications.models import Work
from app.modules.users.models import Profile


class Contest(Base):
    __tablename__ = "contests"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(120))
    conditions: Mapped[str] = mapped_column(Text)
    topic: Mapped[str] = mapped_column(String(250), default="", server_default="")
    # Sparks for the first place.
    prize: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    closes_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint("prize between 0 and 100000", name="prize_range"),
        Index("ix_contests_completed_closes", "completed_at", "closes_at"),
    )


class ContestEntry(Base):
    __tablename__ = "contest_entries"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contest_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("contests.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"))
    # 1, 2 or 3 once the results are in.
    place: Mapped[int | None] = mapped_column(SmallInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    author: Mapped[Profile] = relationship(
        primaryjoin="foreign(ContestEntry.user_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    work: Mapped[Work] = relationship(lazy="joined")

    __table_args__ = (
        # One work from each person, and no two share a place.
        Index("uq_contest_entries_contest_user", "contest_id", "user_id", unique=True),
        Index("uq_contest_entries_contest_place", "contest_id", "place", unique=True),
        Index("ix_contest_entries_user_id", "user_id"),
        Index("ix_contest_entries_work_id", "work_id"),
        CheckConstraint("place between 1 and 3", name="place_range"),
    )


class ContestJudge(Base):
    __tablename__ = "contest_judges"

    contest_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contests.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)

    judge: Mapped[Profile] = relationship(
        primaryjoin="foreign(ContestJudge.user_id) == Profile.user_id", viewonly=True, lazy="joined"
    )

    __table_args__ = (Index("ix_contest_judges_user_id", "user_id"),)


class ContestScore(Base):
    """One judge's mark for one entry."""

    __tablename__ = "contest_scores"

    entry_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contest_entries.id", ondelete="CASCADE"), primary_key=True
    )
    judge_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    score: Mapped[int] = mapped_column(SmallInteger)

    __table_args__ = (
        CheckConstraint("score between 1 and 10", name="score_range"),
        Index("ix_contest_scores_judge_id", "judge_id"),
    )


class ContestVote(Base):
    """A reader's one vote in a contest."""

    __tablename__ = "contest_votes"

    contest_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contests.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    entry_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("contest_entries.id", ondelete="CASCADE"))

    __table_args__ = (
        Index("ix_contest_votes_user_id", "user_id"),
        Index("ix_contest_votes_entry_id", "entry_id"),
    )
