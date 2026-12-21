"""API shapes for awards."""

import uuid
from datetime import datetime

from pydantic import Field

from app.api.schemas import In
from app.modules.awards.models import Award, AwardKind, AwardStatus


class AwardOut(In):
    id: uuid.UUID
    kind: AwardKind
    title: str
    description: str
    contest_title: str
    # Null when there is no contest or it is gone.
    contest_slug: str | None
    entry_title: str
    nomination: str
    place: int | None
    points: int | None
    issuer: str
    note: str
    status: AwardStatus
    created_at: datetime
    # The certificate's number, when one is valid.
    certificate: str | None

    @classmethod
    def of(cls, row: Award, contest_slug: str | None, certificate: str | None) -> "AwardOut":
        return cls(
            id=row.id,
            kind=AwardKind(row.kind),
            title=row.title,
            description=row.description,
            contest_title=row.contest_title,
            contest_slug=contest_slug,
            entry_title=row.entry_title,
            nomination=row.nomination,
            place=row.place,
            points=row.points,
            issuer=row.issuer,
            note=row.note,
            status=AwardStatus(row.status),
            created_at=row.created_at,
            certificate=certificate,
        )


class AwardAdminOut(In):
    award: AwardOut
    author_alias: str
    author_slug: str
    revoke_reason: str | None
    revoked_at: datetime | None


class AwardIn(In):
    """An award given by the administration."""

    author_slug: str = Field(min_length=3, max_length=40)
    kind: AwardKind
    title: str = Field(min_length=1, max_length=180)
    description: str = Field("", max_length=1000)
    contest_slug: str | None = Field(None, max_length=100)
    nomination: str = Field("", max_length=120)
    place: int | None = Field(None, ge=1, le=100)
    note: str = Field("", max_length=1000)
    certificate: bool = True
