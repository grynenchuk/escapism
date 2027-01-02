"""Answers with a picture, or with a word that the browser's own copy is still good."""

from fastapi import Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.media import service
from app.modules.media.models import Media, MediaPurpose

KEEP = {MediaPurpose.STORY: service.KEEP_STORY, MediaPurpose.PROFILE_PHOTO: service.KEEP_FACE}


def headers_of(media: Media, mark: str = "") -> dict[str, str]:
    """A file never changes under its id, so the id is enough to recognise it. `mark` names a copy of it."""
    return {
        "Cache-Control": KEEP.get(MediaPurpose(media.purpose), service.KEEP),
        "ETag": f'"{media.id.hex}{mark}"',
    }


def is_known(request: Request, headers: dict[str, str]) -> bool:
    return headers["ETag"] in request.headers.get("if-none-match", "")


async def small_picture(request: Request, session: AsyncSession, media: Media) -> Response:
    """The picture in the size pages show it in. Whether this person may see it is decided before."""
    headers = headers_of(media, "-small")
    if is_known(request, headers):
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    data, content_type = await service.small(session, media)
    return Response(data, media_type=content_type, headers=headers)
