"""Pictures and voice recordings for posts. Event and community pictures keep their own addresses."""

import re
import uuid

from fastapi import APIRouter, Request, Response, status

from app.api.body import ATTACHMENT_BODY, read_body
from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.core.images import MAX_IMAGE
from app.core.sounds import MAX_SOUND
from app.modules.media import service
from app.modules.media.models import MediaPurpose
from app.modules.media.schemas import MediaOut

router = APIRouter(tags=["media"])


@router.post("/media", status_code=status.HTTP_201_CREATED, openapi_extra=ATTACHMENT_BODY)
async def upload_media(request: Request, user: UserDep, session: SessionDep) -> MediaOut:
    """The body is the file itself: a picture (JPEG, PNG or WEBP) up to 900 KB, or a voice recording up to
    5 MB."""
    declared = request.headers.get("content-type", "")
    data = await read_body(request, MAX_SOUND if declared.startswith("audio/") else MAX_IMAGE)
    return await service.upload(session, user, declared, data)


def _slice(wanted: str, size: int) -> tuple[int, int] | None:
    """The first and last byte of a single `Range: bytes=…`, or None to send everything."""
    found = re.fullmatch(r"bytes=(\d*)-(\d*)", wanted.strip())
    if not found or not any(found.groups()):
        return None
    first, last = found.groups()
    start = int(first) if first else max(size - int(last), 0)
    end = min(int(last), size - 1) if first and last else size - 1
    return (start, end) if start <= end else None


# The most of a video sent in one answer: it begins to play without waiting for the rest, and the player
# asks for what follows.
PIECE = 1024 * 1024


async def _serve(
    session: SessionDep, viewer: OptionalUserDep, media_id: uuid.UUID, request: Request
) -> Response:
    media = await service.readable(session, viewer, media_id)
    tag = f'"{media.id.hex}"'
    headers = {
        "Cache-Control": service.KEEP_STORY if media.purpose == MediaPurpose.STORY else service.KEEP,
        "Accept-Ranges": "bytes",
        "ETag": tag,
    }
    if tag in request.headers.get("if-none-match", ""):
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    # Video players ask for pieces; some will not play without them.
    if part := _slice(request.headers.get("range", ""), media.size):
        start, end = part
        if media.content_type.startswith("video/"):
            end = min(end, start + PIECE - 1)
        headers["Content-Range"] = f"bytes {start}-{end}/{media.size}"
        data = await service.part(session, media, start, end - start + 1)
        return Response(data, status.HTTP_206_PARTIAL_CONTENT, headers, media.content_type)
    return Response(await service.content(session, media), media_type=media.content_type, headers=headers)


@router.get("/media/{media_id}", response_class=Response)
async def media_file(
    media_id: uuid.UUID, request: Request, session: SessionDep, viewer: OptionalUserDep
) -> Response:
    return await _serve(session, viewer, media_id, request)


@router.get("/media/{media_id}/thumb", response_class=Response)
async def media_thumbnail(
    media_id: uuid.UUID, request: Request, session: SessionDep, viewer: OptionalUserDep
) -> Response:
    """The picture itself until thumbnails are made."""
    return await _serve(session, viewer, media_id, request)


@router.delete("/media/{media_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_media(media_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.delete(session, user, media_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
