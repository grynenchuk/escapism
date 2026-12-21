"""API shapes for uploaded pictures."""

import uuid

from app.api.schemas import In
from app.modules.media.models import Media


def media_url(media_id: uuid.UUID) -> str:
    return f"/api/v1/media/{media_id}"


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
