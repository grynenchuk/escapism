"""The two facts the platform cannot reconstruct later: who was here on a day, and who opened a work.

One row per person (or visitor) per day, so refreshing a page adds nothing and the tables stay small.
Days are days in Kyiv. Neither table holds an address or a browser string.
"""

import uuid
from datetime import date

from sqlalchemy import Date, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base


class ActivityDay(Base):
    __tablename__ = "activity_days"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)

    __table_args__ = (Index("ix_activity_days_day", "day"),)


class WorkView(Base):
    __tablename__ = "work_views"

    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    # A keyed digest: of the account, or for a guest of the day, address and browser together.
    visitor: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    __table_args__ = (
        Index("ix_work_views_day", "day"),
        Index("ix_work_views_user_id", "user_id"),
    )
