"""API shapes for balances, history and rewards."""

import uuid
from datetime import datetime

from pydantic import Field, field_validator

from app.api.schemas import In
from app.modules.wallet.models import TransactionKind, WalletTransaction


class WalletOut(In):
    balance: int
    earned: int
    spent: int
    # Today's visit has not been claimed yet.
    daily_available: bool


class TransactionOut(In):
    id: int
    amount: int
    balance_after: int
    kind: TransactionKind
    reason: str
    note: str
    created_at: datetime
    # Filled in the administrator's view only.
    user_alias: str | None
    user_slug: str | None

    @classmethod
    def of(
        cls, row: WalletTransaction, alias: str | None = None, slug: str | None = None
    ) -> "TransactionOut":
        return cls(
            id=row.id,
            amount=row.amount,
            balance_after=row.balance_after,
            kind=TransactionKind(row.kind),
            reason=row.reason,
            note=row.note,
            created_at=row.created_at,
            user_alias=alias,
            user_slug=slug,
        )


class RuleOut(In):
    code: str
    title: str
    amount: int
    daily_cap: int | None
    today: int


class AchievementOut(In):
    code: str
    title: str
    hint: str
    amount: int
    goal: int
    progress: int
    claimed: bool


class LotteryPrizeOut(In):
    code: str
    amount: int
    # In percent.
    chance: float
    item_name: str | None


class WinOut(In):
    code: str
    amount: int
    item_name: str | None


class LotteryOut(In):
    available: bool
    won: WinOut | None
    prizes: list[LotteryPrizeOut]


class WheelSegmentOut(In):
    code: str
    amount: int
    # In percent.
    chance: float
    # The segment also gives an item that is never sold.
    item: bool


class WheelOut(In):
    cost: int
    daily_limit: int
    spins_today: int
    segments: list[WheelSegmentOut]


class SpinIn(In):
    # Made by the client for each spin, so a repeated request is not charged twice.
    request_id: uuid.UUID


class SpinOut(In):
    code: str
    # Which segment the wheel stops on, counted from the top clockwise.
    segment: int
    amount: int
    item_name: str | None
    balance: int


class LetterIn(In):
    # Which of the envelopes on the page was picked. It does not change the odds.
    envelope: int = Field(ge=0, le=8)


class LetterOut(In):
    envelope: int
    code: str
    amount: int
    item_name: str | None


class LettersOut(In):
    available: bool
    # Today's letter, once it is open.
    opened: LetterOut | None
    prizes: list[WheelSegmentOut]


class RewardsOut(In):
    balance: int
    daily_available: bool
    daily_amount: int
    streak: int
    streak_goal: int
    streak_amount: int
    rules: list[RuleOut]
    achievements: list[AchievementOut]
    lottery: LotteryOut
    wheel: WheelOut
    letters: LettersOut
    next_reset: datetime


class PaidOut(In):
    paid: int


class Adjustment(In):
    amount: int = Field(ge=-1_000_000, le=1_000_000)
    note: str = Field(min_length=3, max_length=300)
    # Made by the client for each attempt, so a repeated request is not applied twice.
    request_id: uuid.UUID

    @field_validator("amount")
    @classmethod
    def not_zero(cls, value: int) -> int:
        if value == 0:
            raise ValueError("Сума не може бути нулем.")
        return value


class BalanceOut(In):
    balance: int
