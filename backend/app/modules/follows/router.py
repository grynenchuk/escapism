"""Following authors, the lists of followers and followed, and finding people."""

from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.dependencies import SessionDep, UserDep
from app.api.schemas import Page
from app.modules.follows import service
from app.modules.follows.schemas import PersonOut
from app.modules.publications.schemas import AuthorOut

router = APIRouter()


@router.put("/follows/{slug}", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def follow(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.follow(session, user, slug)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/follows/{slug}", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def unfollow(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.unfollow(session, user, slug)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me/following", tags=["social"])
async def following(
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[AuthorOut]:
    rows, total = await service.following(session, user, limit, offset)
    return Page(items=[AuthorOut(alias=row.alias, slug=row.slug) for row in rows], total=total)


@router.get("/me/followers", tags=["social"])
async def followers(
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[AuthorOut]:
    rows, total = await service.followers(session, user, limit, offset)
    return Page(items=[AuthorOut(alias=row.alias, slug=row.slug) for row in rows], total=total)


@router.get("/people", tags=["social"])
async def people(
    user: UserDep,
    session: SessionDep,
    q: Annotated[str, Query(max_length=60)] = "",
) -> list[PersonOut]:
    found = await service.people(session, user, q)
    return [PersonOut.of(profile, following) for profile, following in found]
