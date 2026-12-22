"""Shapes of the pages of a notebook."""

import uuid
from datetime import datetime

from pydantic import Field

from app.api.schemas import In
from app.modules.publications.models import Note


class NoteIn(In):
    title: str = Field(min_length=1, max_length=180)
    body: str = Field(default="", max_length=20_000)
    folder: str = Field(default="", max_length=60)
    pinned: bool = False


class NoteOut(In):
    id: uuid.UUID
    title: str
    body: str
    folder: str
    pinned: bool
    updated_at: datetime

    @classmethod
    def of(cls, row: Note) -> "NoteOut":
        return cls(
            id=row.id,
            title=row.title,
            body=row.body,
            folder=row.folder,
            pinned=row.pinned,
            updated_at=row.updated_at,
        )
