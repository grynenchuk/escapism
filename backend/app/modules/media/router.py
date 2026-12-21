"""Pictures for posts. Event and community pictures keep their own addresses."""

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


async def _serve(session: SessionDep, viewer: OptionalUserDep, media_id: uuid.UUID) -> Response:
    media, data = await service.read(session, viewer, media_id)
    # A picture never changes under its address, but who may see it can.
    return Response(data, media_type=media.content_type, headers={"Cache-Control": "private, max-age=300"})


@router.get("/media/{media_id}", response_class=Response)
async def media_file(media_id: uuid.UUID, session: SessionDep, viewer: OptionalUserDep) -> Response:
    return await _serve(session, viewer, media_id)


@router.get("/media/{media_id}/thumb", response_class=Response)
async def media_thumbnail(media_id: uuid.UUID, session: SessionDep, viewer: OptionalUserDep) -> Response:
    """The picture itself until thumbnails are made."""
    return await _serve(session, viewer, media_id)


@router.delete("/media/{media_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_media(media_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.delete(session, user, media_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
