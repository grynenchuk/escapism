"""Statistics of authors, the rules of achievements and what each author has earned."""

import uuid
from datetime import date, datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, String, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of


class WorkKind(StrEnum):
    POETRY = "poetry"
    PROSE = "prose"
    OTHER = "other"


class LedgerState(StrEnum):
    PUBLISHED = "published"
    DRAFT = "draft"
    DELETED = "deleted"


class Rarity(StrEnum):
    COMMON = "common"
    UNCOMMON = "uncommon"
    RARE = "rare"
    EPIC = "epic"
    LEGENDARY = "legendary"


class AuthorWork(Base):
    """What statistics remember about one work. No foreign key to it: the memory outlives the work, so
    deleting and publishing again earns nothing twice."""

    __tablename__ = "author_works"

    work_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(10))
    words: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    content_hash: Mapped[str] = mapped_column(String(64))
    state: Mapped[str] = mapped_column(String(10))
    first_published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        CheckConstraint(one_of("kind", WorkKind), name="kind"),
        CheckConstraint(one_of("state", LedgerState), name="state"),
        Index("ix_author_works_user", "user_id", "state"),
    )


class AuthorDay(Base):
    """A day, in Kyiv, on which the author first published something that counts."""

    __tablename__ = "author_days"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)


class AuthorStats(Base):
    """Totals by metric name, and the author's choices for their own page."""

    __tablename__ = "author_stats"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    metrics: Mapped[dict[str, int]] = mapped_column(JSONB, default=dict, server_default=text("'{}'"))
    hide_locked: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    # Null until the totals were first counted.
    counted_on: Mapped[date | None] = mapped_column(Date)


class Achievement(Base):
    """A rule: every condition `{"metric", "threshold"}` must hold."""

    __tablename__ = "achievements"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(60), unique=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(String(400), default="", server_default="")
    # What it says about the author; `description` says how to get it.
    meaning: Mapped[str] = mapped_column(String(600), default="", server_default="")
    category: Mapped[str] = mapped_column(String(40))
    icon: Mapped[str] = mapped_column(String(20), default="feather", server_default="feather")
    rarity: Mapped[str] = mapped_column(String(10), default=Rarity.COMMON, server_default="common")
    conditions: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    is_active: Mapped[bool] = mapped_column(default=True, server_default=text("true"))
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (CheckConstraint(one_of("rarity", Rarity), name="rarity"),)


class UserAchievement(Base):
    """Earned once. A revoked row stays, so the rules never give it again."""

    __tablename__ = "user_achievements"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    achievement_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("achievements.id", ondelete="RESTRICT"), primary_key=True, index=True
    )
    earned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoke_reason: Mapped[str | None] = mapped_column(String(500))

    achievement: Mapped[Achievement] = relationship(lazy="joined")
