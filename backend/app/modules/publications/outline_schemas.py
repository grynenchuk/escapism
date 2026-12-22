"""Shapes of the plot map of a book."""

import uuid
from typing import Literal

from pydantic import Field

from app.api.schemas import In
from app.modules.publications.models import OutlineKind, OutlineNode


class OutlineEdit(In):
    title: str = Field(min_length=1, max_length=180)
    summary: str = Field(default="", max_length=3000)


class OutlineIn(OutlineEdit):
    kind: OutlineKind
    parent_id: uuid.UUID | None = None


class OutlineMove(In):
    direction: Literal["up", "down"]


class OutlineOut(In):
    id: uuid.UUID
    parent_id: uuid.UUID | None
    kind: OutlineKind
    title: str
    summary: str
    position: int

    @classmethod
    def of(cls, row: OutlineNode) -> "OutlineOut":
        return cls(
            id=row.id,
            parent_id=row.parent_id,
            kind=OutlineKind(row.kind),
            title=row.title,
            summary=row.summary,
            position=row.position,
        )
