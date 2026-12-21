"""Shapes of the character cards of a book."""

import uuid

from pydantic import Field

from app.api.schemas import In
from app.modules.publications.models import BookCharacter, CharacterLink


class CharacterIn(In):
    name: str = Field(min_length=1, max_length=120)
    role: str = Field(default="", max_length=120)
    kind: str = Field(default="", max_length=60)
    color: str = Field(default="#8b2938", pattern="^#[0-9a-fA-F]{6}$")
    description: str = Field(default="", max_length=3000)
    arc: str = Field(default="", max_length=3000)


class CharacterLinkIn(In):
    from_id: uuid.UUID
    to_id: uuid.UUID
    relation: str = Field(min_length=1, max_length=120)


class CharacterOut(In):
    id: uuid.UUID
    name: str
    role: str
    kind: str
    color: str
    description: str
    arc: str

    @classmethod
    def of(cls, row: BookCharacter) -> "CharacterOut":
        return cls(
            id=row.id,
            name=row.name,
            role=row.role,
            kind=row.kind,
            color=row.color,
            description=row.description,
            arc=row.arc,
        )


class CharacterLinkOut(In):
    id: uuid.UUID
    from_id: uuid.UUID
    to_id: uuid.UUID
    relation: str

    @classmethod
    def of(cls, row: CharacterLink) -> "CharacterLinkOut":
        return cls(id=row.id, from_id=row.from_id, to_id=row.to_id, relation=row.relation)


class CharacterBoard(In):
    characters: list[CharacterOut]
    links: list[CharacterLinkOut]
