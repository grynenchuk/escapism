"""The two facts the platform cannot reconstruct later: who was here on a day, and who saw a work.

One row per person (or visitor) per day, so refreshing a page adds nothing and the tables stay small.
Days are days in Kyiv. Neither table holds an address or a browser string; nor does the one of page visits.
"""

import uuid
from datetime import date

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    ForeignKey,
    Identity,
    Index,
    Integer,
    SmallInteger,
    String,
    true,
)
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
    # Whether the work itself was opened. Otherwise only its card was seen, or a mark put on it.
    opened: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    # Reported by the page: how far the text was read, in percent, and for how long.
    depth: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    seconds: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

    __table_args__ = (
        Index("ix_work_views_day", "day"),
        Index("ix_work_views_user_id", "user_id"),
    )


class PageVisit(Base):
    """One visitor, day and section of the site. The other facts are those of the first opening that day."""

    __tablename__ = "page_visits"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    visitor: Mapped[str] = mapped_column(String(32), primary_key=True)
    section: Mapped[str] = mapped_column(String(20), primary_key=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    # Kyiv time.
    hour: Mapped[int] = mapped_column(SmallInteger)
    # A campaign or the host of the referring site; empty for a direct visit.
    source: Mapped[str] = mapped_column(String(80))
    device: Mapped[str] = mapped_column(String(10))
    browser: Mapped[str] = mapped_column(String(16))

    __table_args__ = (Index("ix_page_visits_user_id", "user_id"),)


class ClientError(Base):
    """An error seen in browsers, counted once per day for each place and kind of browser."""

    __tablename__ = "client_errors"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    fingerprint: Mapped[str] = mapped_column(String(32), primary_key=True)
    message: Mapped[str] = mapped_column(String(300))
    source: Mapped[str] = mapped_column(String(120))
    section: Mapped[str] = mapped_column(String(20))
    browser: Mapped[str] = mapped_column(String(16))
    times: Mapped[int] = mapped_column(Integer, default=1, server_default="1")


class PageTiming(Base):
    """One measurement of one page load."""

    __tablename__ = "page_timings"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    day: Mapped[date] = mapped_column(Date)
    section: Mapped[str] = mapped_column(String(20))
    device: Mapped[str] = mapped_column(String(10))
    metric: Mapped[str] = mapped_column(String(4))
    value: Mapped[int] = mapped_column(Integer)

    __table_args__ = (Index("ix_page_timings_day", "day", "metric"),)


class SearchTerm(Base):
    """What was searched for on a day, and how often nothing was found."""

    __tablename__ = "search_terms"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    scope: Mapped[str] = mapped_column(String(12), primary_key=True)
    query: Mapped[str] = mapped_column(String(80), primary_key=True)
    times: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    empty: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
