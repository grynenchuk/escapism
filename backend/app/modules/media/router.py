"""Pictures for posts. Event and community pictures keep their own addresses."""

import re
import uuid

from fastapi import APIRouter, Request, Response, status

from app.api.body import IMAGE_BODY, read_body
from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.core.images import MAX_IMAGE
from app.modules.media import service
from app.modules.media.schemas import MediaOut

router = APIRouter(tags=["media"])


@router.post("/media", status_code=status.HTTP_201_CREATED, openapi_extra=IMAGE_BODY)
async def upload_media(request: Request, user: UserDep, session: SessionDep) -> MediaOut:
    """The body is the picture itself: JPEG, PNG or WEBP up to 900 KB."""
    data = await read_body(request, MAX_IMAGE)
    declared = request.headers.get("content-type", "")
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


async def _serve(
    session: SessionDep, viewer: OptionalUserDep, media_id: uuid.UUID, wanted: str = ""
) -> Response:
    media, data = await service.read(session, viewer, media_id)
    # A picture never changes under its address, but who may see it can.
    headers = {"Cache-Control": "private, max-age=300", "Accept-Ranges": "bytes"}
    # Video players ask for pieces; some will not play without them.
    if part := _slice(wanted, len(data)):
        start, end = part
        headers["Content-Range"] = f"bytes {start}-{end}/{len(data)}"
        return Response(data[start : end + 1], 206, headers, media.content_type)
    return Response(data, media_type=media.content_type, headers=headers)


@router.get("/media/{media_id}", response_class=Response)
async def media_file(
    media_id: uuid.UUID, request: Request, session: SessionDep, viewer: OptionalUserDep
) -> Response:
    return await _serve(session, viewer, media_id, request.headers.get("range", ""))


@router.get("/media/{media_id}/thumb", response_class=Response)
async def media_thumbnail(media_id: uuid.UUID, session: SessionDep, viewer: OptionalUserDep) -> Response:
    """The picture itself until thumbnails are made."""
    return await _serve(session, viewer, media_id)


@router.delete("/media/{media_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_media(media_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.delete(session, user, media_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
