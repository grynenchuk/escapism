import uuid
from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, Field, field_validator, model_validator

from app.api.schemas import In
from app.modules.feedback.models import (
    Complaint,
    ComplaintReason,
    ComplaintStatus,
    ComplaintTarget,
    Suggestion,
    SuggestionCategory,
    SuggestionStatus,
)
from app.modules.users.links import web_link

# What a queue can be narrowed to; "open" is new and under review together.
ComplaintFilter = Literal["open", "new", "reviewing", "resolved", "rejected", "all"]
SuggestionFilter = Literal["open", "new", "reviewing", "accepted", "declined", "done", "all"]
TargetState = Literal["visible", "hidden", "closed", "gone", "none"]


class ComplaintIn(In):
    target_type: ComplaintTarget
    # A post's id, or the slug of a work or a profile. Empty for a general complaint.
    target: str = Field(default="", max_length=110)
    reason: ComplaintReason
    details: str = Field(default="", max_length=2000)
    # For a general complaint: where it happened, in the person's own words.
    address: str = Field(default="", max_length=200)

    @model_validator(mode="after")
    def complete(self) -> Self:
        general = self.target_type == ComplaintTarget.GENERAL
        if general != (not self.target):
            raise ValueError("Вкажи, на що скарга." if not general else "Загальна скарга не має об'єкта.")
        if (general or self.reason == ComplaintReason.OTHER) and len(self.details) < 10:
            raise ValueError("Опиши, що сталося (щонайменше 10 знаків).")
        return self


class ComplaintOut(BaseModel):
    """A complaint as its author sees it."""

    id: uuid.UUID
    target_type: ComplaintTarget
    target_label: str
    link: str
    reason: ComplaintReason
    details: str
    status: ComplaintStatus
    answer: str
    created_at: datetime
    decided_at: datetime | None

    @classmethod
    def of(cls, row: Complaint) -> "ComplaintOut":
        return cls(
            id=row.id,
            target_type=ComplaintTarget(row.target_type),
            target_label=row.target_label,
            link=row.link,
            reason=ComplaintReason(row.reason),
            details=row.details,
            status=ComplaintStatus(row.status),
            answer=row.answer,
            created_at=row.created_at,
            decided_at=row.decided_at,
        )


class Sender(BaseModel):
    id: uuid.UUID
    alias: str
    slug: str


class AdminComplaint(ComplaintOut):
    target_id: uuid.UUID | None
    excerpt: str
    reporter: Sender
    decided_by: str | None
    # Open complaints about the same thing, this one included: one decision answers them all.
    same: int
    state: TargetState


class ComplaintDecision(In):
    status: Literal["reviewing", "resolved", "rejected"]
    # Sent to whoever complained.
    answer: str = Field(default="", max_length=500)


class SuggestionIn(In):
    category: SuggestionCategory | None = None
    topic: str = Field(min_length=3, max_length=120)
    body: str = Field(min_length=10, max_length=3000)


class SuggestionOut(BaseModel):
    id: uuid.UUID
    category: SuggestionCategory | None
    topic: str
    body: str
    status: SuggestionStatus
    reply: str
    created_at: datetime
    replied_at: datetime | None

    @classmethod
    def of(cls, row: Suggestion) -> "SuggestionOut":
        return cls(
            id=row.id,
            category=SuggestionCategory(row.category) if row.category else None,
            topic=row.topic,
            body=row.body,
            status=SuggestionStatus(row.status),
            reply=row.reply,
            created_at=row.created_at,
            replied_at=row.replied_at,
        )


class AdminSuggestion(SuggestionOut):
    author: Sender

    @classmethod
    def of(cls, row: Suggestion) -> "AdminSuggestion":
        author = Sender(id=row.author_id, alias=row.author.alias, slug=row.author.slug)
        return cls(**SuggestionOut.of(row).model_dump(), author=author)


class SuggestionAnswer(In):
    status: SuggestionStatus
    reply: str = Field(default="", max_length=500)


class SocialLinksIn(In):
    """Every network is named, so a save cannot drop one by leaving it out. "" takes it off the page."""

    tiktok: str = Field(max_length=500)
    threads: str = Field(max_length=500)
    instagram: str = Field(max_length=500)
    telegram: str = Field(max_length=500)
    facebook: str = Field(max_length=500)

    @field_validator("tiktok", "threads", "instagram", "telegram", "facebook")
    @classmethod
    def secure_address(cls, value: str) -> str:
        address = web_link(value)
        if address is None or (address and not address.lower().startswith("https://")):
            raise ValueError("Потрібна повна адреса, що починається з https://")
        return address


class SocialLinksOut(BaseModel):
    tiktok: str = ""
    threads: str = ""
    instagram: str = ""
    telegram: str = ""
    facebook: str = ""


class SupportMethodIn(In):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=1000)
    url: str = Field(default="", max_length=500)
    details: str = Field(default="", max_length=1000)
    hidden: bool = False

    @field_validator("url")
    @classmethod
    def web_address(cls, value: str) -> str:
        if value and not value.lower().startswith(("https://", "http://")):
            raise ValueError("Посилання має починатися з https:// або http://")
        return value


class SupportIn(In):
    title: str = Field(min_length=1, max_length=120)
    body: str = Field(default="", max_length=5000)
    # In the order they are shown.
    methods: list[SupportMethodIn] = Field(default_factory=list, max_length=20)


class SupportMethodOut(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    url: str
    details: str
    hidden: bool


class SupportOut(BaseModel):
    title: str
    body: str
    methods: list[SupportMethodOut]
    updated_at: datetime | None
