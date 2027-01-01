import uuid
from datetime import datetime

from pydantic import Field

from app.api.schemas import In


class ViolationIn(In):
    points: int = Field(ge=0, le=5)  # none: a warning
    reason: str = Field(min_length=3, max_length=500)


class ViolationOut(In):
    id: uuid.UUID
    points: int
    reason: str
    created_at: datetime
    revoked_at: datetime | None


class StandingOut(In):
    points: int  # those that still count
    silent_until: datetime | None  # null: may write
    violations: list[ViolationOut]  # newest first
