"""A duel, the two texts written for it and the votes. The phase is computed from the times."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of
from app.modules.users.models import Profile


class DuelStatus(StrEnum):
    PENDING = "pending"  # waiting for the opponent
    ACCEPTED = "accepted"
    DECLINED = "declined"
    CANCELLED = "cancelled"  # by the challenger before an answer, or by a moderator


class Duel(Base):
    __tablename__ = "duels"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    challenger_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    opponent_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    theme: Mapped[str] = mapped_column(String(180))
    message: Mapped[str] = mapped_column(String(500), default="", server_default="")
    writing_days: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(10), default=DuelStatus.PENDING, server_default="pending")
    respond_by: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    writing_close_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    voting_close_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Set once, when the duel is found to be over. The winner is null for a draw or too few votes.
    results_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    winner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    challenger: Mapped[Profile] = relationship(
        primaryjoin="foreign(Duel.challenger_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )
    opponent: Mapped[Profile] = relationship(
        primaryjoin="foreign(Duel.opponent_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )

    __table_args__ = (
        CheckConstraint(one_of("status", DuelStatus), name="status"),
        CheckConstraint("challenger_id <> opponent_id", name="two_people"),
        CheckConstraint("writing_days between 1 and 14", name="writing_days"),
        Index("ix_duels_status_voting", "status", "voting_close_at"),
    )


class DuelText(Base):
    __tablename__ = "duel_texts"

    duel_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("duels.id", ondelete="CASCADE"), primary_key=True)
    author_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    title: Mapped[str] = mapped_column(String(180))
    body: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class DuelVote(Base):
    """One per reader and duel, final."""

    __tablename__ = "duel_votes"

    duel_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("duels.id", ondelete="CASCADE"), primary_key=True)
    voter_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    choice_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
