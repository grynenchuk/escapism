"""Communities, membership and community pictures."""

from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request, Response, status

from app.api.body import IMAGE_BODY, read_body
from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.api.schemas import Page
from app.core.images import MAX_IMAGE
from app.modules.communities import service
from app.modules.communities.models import CommunityImageKind, MemberStatus
from app.modules.communities.schemas import (
    CommunityCreate,
    CommunityImageOut,
    CommunityOut,
    CommunityUpdate,
    Invitation,
    MemberOut,
    MemberUpdate,
    Removal,
)
from app.modules.media.service import KEEP as KEEP_MEDIA

router = APIRouter(tags=["communities"])

Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get("/communities")
async def communities(
    session: SessionDep,
    viewer: OptionalUserDep,
    q: Annotated[str, Query(max_length=100)] = "",
    category: Annotated[str, Query(max_length=60)] = "",
    mine: bool = False,
    sort: Literal["newest", "members", "name", "joined"] = "newest",
    limit: Limit = 24,
    offset: Offset = 0,
) -> Page[CommunityOut]:
    items, total = await service.listing(
        session, viewer, q=q, category=category, mine=mine, sort=sort, limit=limit, offset=offset
    )
    return Page(items=items, total=total)


@router.get("/communities/categories")
async def community_categories(session: SessionDep) -> list[str]:
    """The categories in use, for the catalogue's filter."""
    return await service.categories(session)


@router.post("/communities", status_code=status.HTTP_201_CREATED)
async def create_community(body: CommunityCreate, user: UserDep, session: SessionDep) -> CommunityOut:
    return await service.create(session, user, body)


@router.get("/communities/{slug}")
async def community(slug: str, session: SessionDep, viewer: OptionalUserDep) -> CommunityOut:
    return await service.get(session, viewer, slug)


@router.patch("/communities/{slug}")
async def update_community(
    slug: str, body: CommunityUpdate, user: UserDep, session: SessionDep
) -> CommunityOut:
    return await service.update(session, user, slug, body)


@router.delete("/communities/{slug}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_community(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.delete(session, user, slug)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/communities/{slug}/membership")
async def join_community(slug: str, user: UserDep, session: SessionDep) -> CommunityOut:
    return await service.join(session, user, slug)


@router.delete("/communities/{slug}/membership", status_code=status.HTTP_204_NO_CONTENT)
async def leave_community(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.leave(session, user, slug)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/communities/{slug}/members")
async def community_members(
    slug: str,
    session: SessionDep,
    viewer: OptionalUserDep,
    status: MemberStatus = MemberStatus.ACTIVE,
    limit: Limit = 50,
    offset: Offset = 0,
) -> Page[MemberOut]:
    items, total = await service.members(session, viewer, slug, status, limit, offset)
    return Page(items=items, total=total)


@router.post("/communities/{slug}/invitations")
async def invite_member(slug: str, body: Invitation, user: UserDep, session: SessionDep) -> MemberOut:
    return await service.invite(session, user, slug, body.user_slug)


@router.patch("/communities/{slug}/members/{user_slug}")
async def update_member(
    slug: str, user_slug: str, body: MemberUpdate, user: UserDep, session: SessionDep
) -> MemberOut:
    return await service.update_member(session, user, slug, user_slug, body)


@router.delete("/communities/{slug}/members/{user_slug}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(
    slug: str, user_slug: str, user: UserDep, session: SessionDep, body: Removal | None = None
) -> Response:
    await service.remove_member(session, user, slug, user_slug, body.reason if body else "")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/communities/{slug}/images/{kind}",
    status_code=status.HTTP_201_CREATED,
    openapi_extra=IMAGE_BODY,
)
async def set_community_image(
    slug: str, kind: CommunityImageKind, request: Request, user: UserDep, session: SessionDep
) -> CommunityImageOut:
    """The body is the picture itself: JPEG, PNG or WEBP up to 900 KB. It replaces the old one."""
    data = await read_body(request, MAX_IMAGE)
    declared = request.headers.get("content-type", "")
    return await service.set_image(session, user, slug, kind, declared, data)


@router.get("/communities/{slug}/images/{kind}", response_class=Response)
async def community_image(
    slug: str, kind: CommunityImageKind, session: SessionDep, viewer: OptionalUserDep
) -> Response:
    data, content_type = await service.image(session, viewer, slug, kind)
    # A new picture gets a new address (?v=), but who may see it can change.
    return Response(data, media_type=content_type, headers={"Cache-Control": KEEP_MEDIA})


@router.delete("/communities/{slug}/images/{kind}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_community_image(
    slug: str, kind: CommunityImageKind, user: UserDep, session: SessionDep
) -> Response:
    await service.delete_image(session, user, slug, kind)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
