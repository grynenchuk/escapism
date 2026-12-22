"""The writer simulator: one made-up author per account, the texts written in the game and the moves made.

Nothing here is connected to real money, Sparks or contests.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base, one_of
from app.modules.simulator.rules import AVATARS, Direction, Gender, Sheet


class SimCharacter(Base):
    """The player's character. Its row is locked while a move is made."""

    __tablename__ = "sim_characters"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)

    name: Mapped[str] = mapped_column(String(70))
    nickname: Mapped[str] = mapped_column(String(40))
    job: Mapped[str] = mapped_column(String(80), default="", server_default="")
    story: Mapped[str] = mapped_column(String(500), default="", server_default="")
    gender: Mapped[str] = mapped_column(String(6))
    direction: Mapped[str] = mapped_column(String(6))
    city: Mapped[str] = mapped_column(String(40), default="", server_default="")
    style: Mapped[str] = mapped_column(String(40), default="", server_default="")
    goal: Mapped[str] = mapped_column(String(12), default="", server_default="")
    avatar_index: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")

    week: Mapped[int] = mapped_column(Integer)
    hours: Mapped[int] = mapped_column(SmallInteger)
    inspiration: Mapped[int] = mapped_column(SmallInteger)
    # Grows without a limit over many weeks, so not a 32-bit number.
    money: Mapped[int] = mapped_column(BigInteger)
    reputation: Mapped[int] = mapped_column(Integer)
    followers: Mapped[int] = mapped_column(Integer)
    skill: Mapped[int] = mapped_column(Integer)
    charisma: Mapped[int] = mapped_column(Integer)
    income_total: Mapped[int] = mapped_column(BigInteger)
    income_literary: Mapped[int] = mapped_column(BigInteger)

    # The terms of this week's actions, how often each was done, and whether the event is settled.
    week_state: Mapped[dict[str, Any]] = mapped_column(JSONB)
    last_message: Mapped[str] = mapped_column(String(300))
    rules_version: Mapped[int] = mapped_column(SmallInteger)
    # Goes up with every move, so a second tab cannot act on what it no longer sees.
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (
        CheckConstraint(one_of("gender", Gender), name="gender_known"),
        CheckConstraint(one_of("direction", Direction), name="direction_known"),
        CheckConstraint(f"avatar_index between 0 and {AVATARS - 1}", name="avatar_known"),
        CheckConstraint("week >= 1 and hours >= 0", name="time_valid"),
        CheckConstraint("inspiration between 0 and 100", name="inspiration_range"),
        CheckConstraint(
            "money >= 0 and reputation >= 0 and followers >= 0 and skill >= 0 and charisma >= 0"
            " and income_total >= 0 and income_literary >= 0",
            name="not_negative",
        ),
    )


class SimWork(Base):
    """A text written in the game. It belongs to the person, so starting over keeps it."""

    __tablename__ = "sim_works"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(100))
    body: Mapped[str] = mapped_column(Text, default="", server_default="")
    # Empty for texts written in a game contest, which are not scored.
    quality: Mapped[int | None] = mapped_column(SmallInteger)
    week: Mapped[int] = mapped_column(Integer)
    # The paper it was written on; empty for texts older than the choice.
    sheet: Mapped[str] = mapped_column(String(12), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(f"sheet = '' or {one_of('sheet', Sheet)}", name="sheet_known"),
        Index("ix_sim_works_user_id", "user_id", "id"),
    )


class SimMove(Base):
    """A move that was made, so that sending the same request again does nothing."""

    __tablename__ = "sim_moves"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    character_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sim_characters.id", ondelete="CASCADE"))
    request_id: Mapped[uuid.UUID]
    type: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("character_id", "request_id", name="uq_sim_moves_request"),)
