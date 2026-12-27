"""Titles and ranks, and the history of who held which."""

import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of


class TitleKind(StrEnum):
    RANK = "rank"  # given by the rules
    HONORARY = "honorary"  # given by a person
    STATUS = "status"  # by either; may expire


# For those who helped to make Escapism. Given by a person, only once, and for good.
CREATOR = "escapism_creator"


class Title(Base):
    __tablename__ = "titles"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(60), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(String(400), default="", server_default="")
    kind: Mapped[str] = mapped_column(String(10))
    # The highest is shown when the author has not chosen.
    priority: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # As in achievements. Empty: only a person can give it.
    conditions: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, server_default=text("'[]'"))
    # How long it lasts from the day it is given; null for good.
    duration_days: Mapped[int | None] = mapped_column(Integer)
    is_active: Mapped[bool] = mapped_column(default=True, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(one_of("kind", TitleKind), name="kind"),
        CheckConstraint("duration_days > 0", name="duration"),
    )


class UserTitle(Base):
    __tablename__ = "user_titles"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("titles.id", ondelete="RESTRICT"), index=True)
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Null when the rules gave it.
    granted_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    reason: Mapped[str] = mapped_column(String(500), default="", server_default="")
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Chosen as the one to show first.
    is_primary: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoke_reason: Mapped[str | None] = mapped_column(String(500))

    title: Mapped[Title] = relationship(lazy="joined")

    __table_args__ = (
        Index("uq_user_titles_primary", "user_id", unique=True, postgresql_where=text("is_primary")),
    )
