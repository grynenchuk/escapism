"""API shapes of the events of the month."""

from datetime import datetime

from app.api.schemas import In


class MonthTaskOut(In):
    code: str
    title: str
    hint: str
    goal: int
    progress: int
    amount: int
    # The Sparks are already in the wallet.
    paid: bool


class MonthlyOut(In):
    # "2026-12"
    month: str
    title: str
    lead: str
    tasks: list[MonthTaskOut]
    done: int
    # How many of the tasks bring the month's own reward, and how large it is.
    needed: int
    finale: int
    finale_paid: bool
    ends_at: datetime
    # Today included, so the last day of the month is 1.
    days_left: int
    # Months ever completed.
    completed: int
