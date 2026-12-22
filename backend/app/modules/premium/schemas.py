"""API shapes of Premium and promotion."""

import uuid
from datetime import datetime
from enum import StrEnum

from pydantic import Field, model_validator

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
