from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, StringConstraints

from app.core.config import get_settings
from app.models import Media, Profile


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class In(BaseModel):
    """Unknown fields are refused, so a typo in the client is an error and not a silent no-op."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def Text(max_length: int, min_length: int = 0):
    return Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=min_length, max_length=max_length)
    ]


class Page[T](BaseModel):
    items: list[T]
    total: int


class Ok(BaseModel):
    ok: Literal[True] = True


class Image(BaseModel):
    """Widths that exist at `{base}/{width}.webp`. Empty while the file is being processed."""

    id: UUID
    base: str
    widths: list[int]
    ratio: float

    @classmethod
    def of(cls, media: Media | None) -> "Image | None":
        if media is None:
            return None
        return cls(
            id=media.id,
            base=f"/media/{media.id}",
            widths=media.variants,
            ratio=round(media.width / media.height, 4),
        )

    def largest(self) -> str | None:
        return f"{get_settings().site_url}{self.base}/{max(self.widths)}.webp" if self.widths else None


class PersonOut(BaseModel):
    """How a person appears next to their works and comments."""

    id: UUID
    alias: str
    slug: str | None  # none while the profile is private
    photo: Image | None

    @classmethod
    def of(cls, profile: Profile) -> "PersonOut":
        return cls(
            id=profile.user_id,
            alias=profile.alias,
            slug=profile.slug if profile.is_public else None,
            photo=Image.of(profile.photo) if profile.is_public else None,
        )


class LabelOut(Out):
    id: str
    label: str


Moment = datetime
