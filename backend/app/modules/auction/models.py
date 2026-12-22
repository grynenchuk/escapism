"""The weekly author auction: one bid per person for each week, and who won it."""

import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base


class AuctionBid(Base):
    """What a person has put down for a week. Raising it replaces the amount; the Sparks are already taken."""

    __tablename__ = "auction_bids"

    # The Monday of the week in which the winner is featured.
    week: Mapped[date] = mapped_column(Date, primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    amount: Mapped[int] = mapped_column(Integer)
    bid_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("clock_timestamp()")
    )

    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        Index("ix_auction_bids_user_id", "user_id"),
    )


class AuctionResult(Base):
    """A settled week. Its existence is what stops it being settled twice."""

    __tablename__ = "auction_results"

    week: Mapped[date] = mapped_column(Date, primary_key=True)
    winner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    amount: Mapped[int] = mapped_column(Integer)
    settled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (Index("ix_auction_results_winner_id", "winner_id"),)
