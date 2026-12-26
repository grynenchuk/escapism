"""Contests, their entries, ballots, judges, scores and confirmed results. Awards live in modules/awards."""

import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of
from app.modules.publications.models import Category
from app.modules.users.models import Profile


class ContestStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    CANCELLED = "cancelled"


class EntryStatus(StrEnum):
    ACTIVE = "active"
    REMOVED = "removed"  # by the curator, with a reason
    INELIGIBLE = "ineligible"  # its author lost the right to take part


class ContestScope(StrEnum):
    """Who may enter."""

    COMMUNITY = "community"  # active members of the community
    FOLLOWERS = "followers"  # those who follow the organiser
    OFFICIAL = "official"  # the platform's own, open to all
    PUBLIC = "public"  # contests from before scopes; no new ones


class Judging(StrEnum):
    READERS = "readers"  # one ranked ballot each
    JURY = "jury"  # invited judges score by criteria
    MIXED = "mixed"  # both: the jury's mark weighs JURY_SHARE, the readers' ballots the rest


# The judging that has a jury, and the judging in which readers vote.
WITH_JURY = (Judging.JURY, Judging.MIXED)
WITH_BALLOTS = (Judging.READERS, Judging.MIXED)
JURY_SHARE = 0.7


class ResultsVisibility(StrEnum):
    PUBLIC = "public"
    PARTICIPANTS = "participants"


class JudgeStatus(StrEnum):
    INVITED = "invited"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    REMOVED = "removed"
    # Offered to judge; nothing until the organiser invites them.
    REQUESTED = "requested"


class QualificationKind(StrEnum):
    ORGANIZER = "organizer"
    JUDGE = "judge"


class QualificationLevel(StrEnum):
    BASIC = "basic"
    SENIOR = "senior"


class QualificationStatus(StrEnum):
    PENDING = "pending"
    ACTIVE = "active"
    REJECTED = "rejected"
    REVOKED = "revoked"


class Contest(Base):
    __tablename__ = "contests"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    title: Mapped[str] = mapped_column(String(180))
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    # Null once the organiser deleted their account: the contest and others' poems stay.
    curator_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    scope: Mapped[str] = mapped_column(String(10), default=ContestScope.FOLLOWERS, server_default="public")
    community_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("communities.id", ondelete="SET NULL"), index=True
    )
    category_id: Mapped[str | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), index=True
    )
    rules: Mapped[str] = mapped_column(Text, default="", server_default="")
    requirements: Mapped[str] = mapped_column(Text, default="", server_default="")
    nominations: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default=text("'[]'"))
    judging: Mapped[str] = mapped_column(String(8), default=Judging.READERS, server_default="readers")
    # [{"name": str, "max": int, "weight": int}]; used by the jury.
    criteria: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, server_default=text("'[]'"))
    # How many judges read each entry; null means all of them.
    judges_per_entry: Mapped[int | None] = mapped_column(Integer)
    anonymous: Mapped[bool] = mapped_column(default=True, server_default=text("true"))
    held_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    results_announce_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    results_visibility: Mapped[str] = mapped_column(
        String(12), default=ResultsVisibility.PUBLIC, server_default="public"
    )
    # The outcome as it was when judging closed. Later changes to accounts or ballots do not move it.
    standings: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(10), default=ContestStatus.DRAFT, server_default="draft")
    submissions_open_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    submissions_close_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    voting_close_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    points_first: Mapped[int] = mapped_column(Integer, default=3, server_default="3")
    points_second: Mapped[int] = mapped_column(Integer, default=2, server_default="2")
    points_third: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    max_entries_per_author: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    max_participants: Mapped[int | None] = mapped_column(Integer)
    # When voting was found to be over and participants were told. Set once.
    results_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # When the curator last confirmed the results. Null: no awards yet.
    results_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    category: Mapped[Category | None] = relationship(lazy="selectin")
    curator: Mapped[Profile | None] = relationship(
        primaryjoin="foreign(Contest.curator_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )

    __table_args__ = (
        CheckConstraint(one_of("status", ContestStatus), name="status"),
        CheckConstraint(one_of("scope", ContestScope), name="scope"),
        CheckConstraint(one_of("judging", Judging), name="judging"),
        CheckConstraint(one_of("results_visibility", ResultsVisibility), name="results_visibility"),
        CheckConstraint("judges_per_entry > 0", name="judges_per_entry"),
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


# An entry with its points, first places, second places and place. It lives here, not in the service, because
# `summary` needs it while the service is still being imported.
Standing = tuple[ContestEntry, float, int, int, int | None]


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


class ContestDecision(Base):
    """One confirmation of the results. A correction adds a row; the earlier ones stay."""

    __tablename__ = "contest_decisions"

    contest_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contests.id", ondelete="CASCADE"), primary_key=True
    )
    revision: Mapped[int] = mapped_column(Integer, primary_key=True)
    actor_label: Mapped[str] = mapped_column(String(320))
    reason: Mapped[str] = mapped_column(String(500), default="", server_default="")
    decisions: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ContestJudge(Base):
    __tablename__ = "contest_judges"

    contest_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contests.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    status: Mapped[str] = mapped_column(String(10), default=JudgeStatus.INVITED, server_default="invited")
    invited_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    profile: Mapped[Profile] = relationship(
        primaryjoin="foreign(ContestJudge.user_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )

    __table_args__ = (
        CheckConstraint(one_of("status", JudgeStatus), name="status"),
        Index("ix_contest_judges_user_id", "user_id"),
    )


class ContestAssignment(Base):
    """An entry a judge is to score, when not every judge reads every entry."""

    __tablename__ = "contest_assignments"

    entry_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contest_entries.id", ondelete="CASCADE"), primary_key=True
    )
    judge_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    contest_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("contests.id", ondelete="CASCADE"), index=True)


class ContestScore(Base):
    """One saving of a judge's marks. Rows are only added (a trigger refuses updates): the latest
    revision counts and the earlier ones are the history."""

    __tablename__ = "contest_scores"

    entry_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contest_entries.id", ondelete="CASCADE"), primary_key=True
    )
    judge_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    revision: Mapped[int] = mapped_column(Integer, primary_key=True)
    contest_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("contests.id", ondelete="CASCADE"), index=True)
    marks: Mapped[list[int]] = mapped_column(JSONB)  # in the order of the criteria
    total: Mapped[float | None] = mapped_column(Numeric(5, 2, asdecimal=False))  # null when recused
    comment: Mapped[str] = mapped_column(String(2000), default="", server_default="")
    recused: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ContestQualification(Base):
    """A permission to organise or to judge: asked for, granted, refused or revoked. Never deleted while
    the account lives, so the rows are the history."""

    __tablename__ = "contest_qualifications"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(10))
    level: Mapped[str | None] = mapped_column(String(8))  # organisers only
    category_id: Mapped[str | None] = mapped_column(
        ForeignKey("categories.id", ondelete="CASCADE"), index=True
    )  # what a judge is competent in; null is any
    status: Mapped[str] = mapped_column(String(10))
    message: Mapped[str] = mapped_column(String(1000), default="", server_default="")
    note: Mapped[str] = mapped_column(String(500), default="", server_default="")
    decided_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    profile: Mapped[Profile] = relationship(
        primaryjoin="foreign(ContestQualification.user_id) == Profile.user_id",
        viewonly=True,
        lazy="selectin",
    )
    category: Mapped[Category | None] = relationship(lazy="selectin")

    __table_args__ = (
        CheckConstraint(one_of("kind", QualificationKind), name="kind"),
        CheckConstraint(one_of("status", QualificationStatus), name="status"),
        CheckConstraint(f"level is null or {one_of('level', QualificationLevel)}", name="level"),
        # One open request or grant for the same thing.
        Index(
            "uq_contest_qualifications_open",
            "user_id",
            "kind",
            text("coalesce(category_id, '')"),
            unique=True,
            postgresql_where=text("status in ('pending', 'active')"),
        ),
        Index("ix_contest_qualifications_status", "status", "created_at"),
    )
