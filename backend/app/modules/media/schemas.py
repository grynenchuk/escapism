"""API shapes for uploaded pictures."""

import uuid

from pydantic import Field

from app.api.schemas import In
from app.core.sounds import MAX_SECONDS
from app.modules.media.models import Media


def media_url(media_id: uuid.UUID) -> str:
    return f"/api/v1/media/{media_id}"


class VoiceIn(In):
    """A recording uploaded beforehand for this post or work."""

    media_id: uuid.UUID
    seconds: int = Field(ge=1, le=MAX_SECONDS)
    # How loud it is, a digit for each part of it.
    wave: str = Field(pattern=r"^[0-9]{16,64}$")
    caption: str = Field(default="", max_length=80)


class VoiceOut(In):
    id: uuid.UUID
    url: str
    seconds: int
    wave: str
    caption: str


class MediaOut(In):
    id: uuid.UUID
    url: str
    thumb_url: str
    content_type: str
    size: int
    width: int | None
    height: int | None

    @classmethod
    def of(cls, row: Media) -> "MediaOut":
        return cls(
            id=row.id,
            url=media_url(row.id),
            thumb_url=f"{media_url(row.id)}/thumb",
            content_type=row.content_type,
            size=row.size,
            width=row.width,
            height=row.height,
        )
