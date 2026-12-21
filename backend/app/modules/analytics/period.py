"""A range of whole days in Kyiv, the range before it, and the steps of a chart."""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Literal

from app.core.errors import Invalid
from app.modules.analytics.tracking import KYIV, today

Bucket = Literal["day", "week", "month"]
LONGEST_DAYS = 1100


@dataclass(frozen=True)
class Period:
    """Both ends included."""

    start: date
    end: date

    @property
    def days(self) -> int:
        return (self.end - self.start).days + 1

    @property
    def previous(self) -> "Period":
        """The same number of days, right before."""
        return Period(self.start - timedelta(days=self.days), self.start - timedelta(days=1))

    @property
    def bucket(self) -> Bucket:
        return "day" if self.days <= 92 else "week" if self.days <= 370 else "month"

    @property
    def starts_at(self) -> datetime:
        return datetime.combine(self.start, time.min, KYIV)

    @property
    def ends_before(self) -> datetime:
        return datetime.combine(self.end + timedelta(days=1), time.min, KYIV)

    def steps(self) -> list[date]:
        """The first day of every bucket the period touches, as `date_trunc` names them."""
        found: list[date] = []
        cursor = bucket_of(self.start, self.bucket)
        while cursor <= self.end:
            found.append(cursor)
            if self.bucket == "month":
                cursor = (cursor + timedelta(days=32)).replace(day=1)
            else:
                cursor += timedelta(days=7 if self.bucket == "week" else 1)
        return found


def bucket_of(day: date, bucket: Bucket) -> date:
    if bucket == "week":
        return day - timedelta(days=day.weekday())
    return day.replace(day=1) if bucket == "month" else day


def period(start: date | None, end: date | None) -> Period:
    """The last thirty days unless told otherwise. A future end is today."""
    end = min(end or today(), today())
    start = start or end - timedelta(days=29)
    if start > end:
        raise Invalid("Початок періоду пізніше за кінець.", "bad_period")
    if (end - start).days >= LONGEST_DAYS:
        raise Invalid("Період задовгий: щонайбільше три роки.", "period_too_long")
    return Period(start, end)
