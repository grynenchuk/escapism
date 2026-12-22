"""API shapes of Premium and promotion."""

import uuid
from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, Field, model_validator

from app.api.schemas import In
from app.modules.publications.schemas import WorkCard
from app.modules.social.schemas import PostOut


class PlanCode(StrEnum):
    WEEK = "week"
    MONTH = "month"
    SEASON = "season"


class PlanOut(In):
    code: PlanCode
    days: int
    price: int


class PremiumOut(In):
    active: bool
    until: datetime | None
    balance: int
    plans: list[PlanOut]


class BuyPremium(In):
    plan: PlanCode
    # The price the person saw. It is only compared: the server charges its own.
    expected_price: int = Field(ge=0)
    request_id: uuid.UUID


class PremiumLevel(StrEnum):
    NEWCOMER = "newcomer"
    REGULAR = "regular"  # three months in a row
    LEGEND = "legend"  # six months in a row


class PremiumView(StrEnum):
    CLUB = "club"
    FADING = "fading"


class PremiumMember(BaseModel):
    user_id: uuid.UUID
    alias: str
    purchases: int
    spent: int
    # Days of Premium without a break, up to the end of what is paid for. Zero once it has ended.
    streak_days: int
    level: PremiumLevel | None
    last_plan_days: int
    until: datetime | None
    active: bool
    balance: int
    # Sparks missing to buy the last plan again at today's price.
    short: int


class PremiumClub(BaseModel):
    """Who buys Premium. The counts are of everyone, whatever view is shown."""

    buyers: int
    active: int
    returning: int
    fading: int
    spent: int
    items: list[PremiumMember]
    total: int


class PremiumPeriod(BaseModel):
    bought_at: datetime
    days: int
    price: int
    starts_at: datetime
    ends_at: datetime
    # Whole days without Premium before this one began. Zero for a first purchase or an extension.
    gap_days: int


class PremiumChronicle(BaseModel):
    until: datetime | None
    active: bool
    periods: list[PremiumPeriod]


class PromotionPlanOut(In):
    hours: int
    # What this person pays, and what it costs without Premium.
    price: int
    full_price: int


class PromotionTarget(StrEnum):
    POST = "post"
    WORK = "work"


class PromotionOut(In):
    id: uuid.UUID
    target: PromotionTarget
    target_id: uuid.UUID
    title: str
    hours: int
    price: int
    views: int
    created_at: datetime
    ends_at: datetime
    active: bool


class PromotionsOut(In):
    balance: int
    plans: list[PromotionPlanOut]
    # Premium's free promotion can be used now, for this many hours.
    free_available: bool
    free_hours: int
    max_active: int
    items: list[PromotionOut]


class Promote(In):
    post_id: uuid.UUID | None = None
    work_id: uuid.UUID | None = None
    hours: int
    expected_price: int = Field(ge=0)
    request_id: uuid.UUID

    @model_validator(mode="after")
    def one_target(self) -> "Promote":
        if (self.post_id is None) == (self.work_id is None):
            raise ValueError("Обери один допис або твір.")
        return self


class PromotedOut(In):
    posts: list[PostOut]
    works: list[WorkCard]
