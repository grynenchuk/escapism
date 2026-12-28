"""A duel of two people or two teams, their texts and the votes; and the themes of the week, which anyone
may join. Phases are computed from the times."""

import uuid
from datetime import date, datetime
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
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


class DuelStatus(StrEnum):
    PENDING = "pending"  # waiting for the opponent
    ACCEPTED = "accepted"
    DECLINED = "declined"
    CANCELLED = "cancelled"  # by the challenger before an answer, or by a moderator


class Side(StrEnum):
    CHALLENGER = "challenger"
    OPPONENT = "opponent"


class Outcome(StrEnum):
    WIN = "win"
    DRAW = "draw"
    FEW_VOTES = "few_votes"  # too few readers for a winner to be counted
    NO_CONTEST = "no_contest"  # someone wrote nothing


MAX_TEAM = 3


class Duel(Base):
    """The challenger and the opponent are the captains; alone, each is the whole of their team."""

    __tablename__ = "duels"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    challenger_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    opponent_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    theme: Mapped[str] = mapped_column(String(180))
    message: Mapped[str] = mapped_column(String(500), default="", server_default="")
    team_size: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    writing_days: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(10), default=DuelStatus.PENDING, server_default="pending")
    respond_by: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Sparks each of two rivals puts in; only one on one. Settled once: paid to the winner or given back.
    stake: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    stake_settled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    writing_close_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    voting_close_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Set once, when the duel is found to be over. The winner is the captain of the winning side, and null
    # for a draw or too few votes.
    results_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    outcome: Mapped[str | None] = mapped_column(String(12))
    winner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    challenger: Mapped[Profile] = relationship(
        primaryjoin="foreign(Duel.challenger_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )
    opponent: Mapped[Profile] = relationship(
        primaryjoin="foreign(Duel.opponent_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )
    # Everyone called to it, the captains included.
    members: Mapped[list["DuelMember"]] = relationship(
        viewonly=True, lazy="selectin", order_by="DuelMember.created_at, DuelMember.user_id"
    )

    __table_args__ = (
        CheckConstraint(one_of("status", DuelStatus), name="status"),
        CheckConstraint("challenger_id <> opponent_id", name="two_people"),
        CheckConstraint("writing_days between 1 and 14", name="writing_days"),
        CheckConstraint(f"team_size between 1 and {MAX_TEAM}", name="team_size"),
        CheckConstraint(one_of("outcome", Outcome), name="outcome"),
        Index("ix_duels_status_voting", "status", "voting_close_at"),
    )


class DuelCall(Base):
    """An open challenge, one on one: whoever answers first is the rival. It becomes a duel then and is
    deleted here, as it is when taken back."""

    __tablename__ = "duel_calls"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    theme: Mapped[str] = mapped_column(String(180))
    message: Mapped[str] = mapped_column(String(500), default="", server_default="")
    writing_days: Mapped[int] = mapped_column(Integer)
    # The author's text, written with the call; sealed like any other.
    title: Mapped[str] = mapped_column(String(180), default="", server_default="")
    body: Mapped[str] = mapped_column(Text, default="", server_default="")
    stake: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    author: Mapped[Profile] = relationship(
        primaryjoin="foreign(DuelCall.author_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )

    __table_args__ = (CheckConstraint("writing_days between 1 and 14", name="writing_days"),)


class DuelMember(Base):
    """Someone on one of the sides. Until they agree, `accepted_at` is null."""

    __tablename__ = "duel_members"

    duel_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("duels.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    side: Mapped[str] = mapped_column(String(10))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )

    profile: Mapped[Profile] = relationship(
        primaryjoin="foreign(DuelMember.user_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )

    __table_args__ = (CheckConstraint(one_of("side", Side), name="side"),)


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
    """One per reader and duel, final. The choice is the captain of a side."""

    __tablename__ = "duel_votes"

    duel_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("duels.id", ondelete="CASCADE"), primary_key=True)
    voter_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    choice_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class WeekTheme(Base):
    """A theme of one week, from its Monday in Kyiv. Its times follow from `week`."""

    __tablename__ = "duel_themes"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    week: Mapped[date] = mapped_column(Date)
    title: Mapped[str] = mapped_column(String(180))
    description: Mapped[str] = mapped_column(String(500), default="", server_default="")
    results_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    outcome: Mapped[str | None] = mapped_column(String(12))
    # On the old site the two texts of a theme were also an ordinary duel. The point is counted there.
    duel_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("duels.id", ondelete="SET NULL"), index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )

    __table_args__ = (
        UniqueConstraint("week", "title"),
        CheckConstraint(one_of("outcome", Outcome), name="outcome"),
    )


class ThemeEntry(Base):
    __tablename__ = "duel_theme_entries"

    theme_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("duel_themes.id", ondelete="CASCADE"), primary_key=True
    )
    author_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    title: Mapped[str] = mapped_column(String(180))
    body: Mapped[str] = mapped_column(Text)
    # Only for the best, once the week is over: a win alone, a draw with others.
    result: Mapped[str | None] = mapped_column(String(4))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    profile: Mapped[Profile] = relationship(
        primaryjoin="foreign(ThemeEntry.author_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )

    __table_args__ = (CheckConstraint("result in ('win', 'draw')", name="result"),)


class ThemeVote(Base):
    """One per reader and theme, final. It goes with the entry it was given to."""

    __tablename__ = "duel_theme_votes"

    theme_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    voter_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    author_id: Mapped[uuid.UUID] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        ForeignKeyConstraint(
            ["theme_id", "author_id"],
            ["duel_theme_entries.theme_id", "duel_theme_entries.author_id"],
            ondelete="CASCADE",
        ),
        Index("ix_duel_theme_votes_entry", "theme_id", "author_id"),
    )
