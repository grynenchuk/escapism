"""API shapes of the editors' notes and proposals."""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.api.schemas import In
from app.modules.editorial.models import EditorialNote, EditorialProposal


class EditorialNoteOut(BaseModel):
    id: uuid.UUID
    quote: str
    body: str
    editor: str
    created_at: datetime

    @classmethod
    def of(cls, row: EditorialNote) -> "EditorialNoteOut":
        return cls(
            id=row.id, quote=row.quote, body=row.body, editor=row.editor.alias, created_at=row.created_at
        )


class ProposalOut(BaseModel):
    id: uuid.UUID
    body: str
    comment: str
    editor: str
    created_at: datetime
    # The author has changed the text since: the proposal can only be refused.
    stale: bool

    @classmethod
    def of(cls, row: EditorialProposal, current: str) -> "ProposalOut":
        return cls(
            id=row.id,
            body=row.body,
            comment=row.comment,
            editor=row.editor.alias,
            created_at=row.created_at,
            stale=row.base_body != current,
        )


class EditorialOut(BaseModel):
    # The author lets the editors work with their texts.
    open: bool
    # The person asking may add notes and propose a version.
    can_edit: bool
    is_author: bool
    notes: list[EditorialNoteOut]
    # Seen by the author and the editors only.
    proposal: ProposalOut | None


class EditorialNoteIn(In):
    quote: str = Field("", max_length=500)
    body: str = Field(min_length=1, max_length=1000)


class ProposalIn(BaseModel):
    # Taken as typed: spaces and line breaks are part of a text.
    body: str = Field(min_length=1, max_length=200_000)
    comment: str = Field("", max_length=1000)


class ProposalDecision(BaseModel):
    accept: bool
