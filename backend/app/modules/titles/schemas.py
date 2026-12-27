"""API shapes for titles, and the small shapes the other honours share."""

import uuid
from datetime import datetime

from pydantic import AwareDatetime, Field

from app.api.schemas import In
from app.modules.titles.models import Title, TitleKind, UserTitle


class Condition(In):
    metric: str = Field(max_length=30)
    threshold: int = Field(ge=1, le=100_000_000)


class Reason(In):
    reason: str = Field(min_length=3, max_length=500)


class UserTitleOut(In):
    id: uuid.UUID
    code: str
    name: str
    description: str
    kind: TitleKind
    priority: int
    granted_at: datetime
    expires_at: datetime | None
    # False once expired: still part of the history.
    active: bool
    primary: bool

    @classmethod
    def of(cls, row: UserTitle, *, active: bool) -> "UserTitleOut":
        return cls(
            id=row.id,
            code=row.title.code,
            name=row.title.name,
            description=row.title.description,
            kind=TitleKind(row.title.kind),
            priority=row.title.priority,
            granted_at=row.granted_at,
            expires_at=row.expires_at,
            active=active,
            primary=row.is_primary and active,
        )


class TitleIn(In):
    code: str = Field(pattern=r"^[a-z0-9_]{2,60}$")
    name: str = Field(min_length=1, max_length=120)
    description: str = Field("", max_length=400)
    kind: TitleKind
    priority: int = Field(0, ge=0, le=1000)
    conditions: list[Condition] = Field(default_factory=list, max_length=5)
    duration_days: int | None = Field(None, ge=1, le=3650)
    is_active: bool = True


class TitleUpdate(In):
    name: str | None = Field(None, min_length=1, max_length=120)
    description: str | None = Field(None, max_length=400)
    priority: int | None = Field(None, ge=0, le=1000)
    conditions: list[Condition] | None = Field(None, max_length=5)
    duration_days: int | None = Field(None, ge=1, le=3650)
    is_active: bool | None = None


class TitleOut(In):
    id: uuid.UUID
    code: str
    name: str
    description: str
    kind: TitleKind
    priority: int
    conditions: list[Condition]
    duration_days: int | None
    is_active: bool

    @classmethod
    def of(cls, row: Title) -> "TitleOut":
        return cls(
            id=row.id,
            code=row.code,
            name=row.name,
            description=row.description,
            kind=TitleKind(row.kind),
            priority=row.priority,
            conditions=[Condition(**c) for c in row.conditions],
            duration_days=row.duration_days,
            is_active=row.is_active,
        )


class TitleGrant(In):
    author_slug: str = Field(min_length=3, max_length=40)
    reason: str = Field("", max_length=500)
    # Overrides the title's own duration.
    expires_at: AwareDatetime | None = None
    primary: bool = False


class TitleHolderOut(In):
    id: uuid.UUID
    title: UserTitleOut
    author_alias: str
    author_slug: str
    reason: str
    revoked_at: datetime | None
    revoke_reason: str | None
