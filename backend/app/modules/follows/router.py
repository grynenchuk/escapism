"""Following authors, the lists of followers and followed, and finding people."""

from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.api.schemas import Page
from app.modules.follows import service
from app.modules.follows.schemas import PersonOut, TopAuthorOut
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
    return Page(items=[AuthorOut.of(row) for row in rows], total=total)


@router.get("/me/followers", tags=["social"])
async def followers(
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[AuthorOut]:
    rows, total = await service.followers(session, user, limit, offset)
    return Page(items=[AuthorOut.of(row) for row in rows], total=total)


@router.get("/people", tags=["social"])
async def people(
    user: UserDep,
    session: SessionDep,
    q: Annotated[str, Query(max_length=60)] = "",
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
    offset: Annotated[int, Query(ge=0)] = 0,
    online: bool = False,
) -> list[PersonOut]:
    """Without `q`, everyone with an open profile, the newest first."""
    found = await service.people(session, user, q, limit, offset, online)
    return [PersonOut.of(*row) for row in found]


@router.get("/people/top", tags=["social"])
async def top_authors(
    viewer: OptionalUserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 100,
) -> list[TopAuthorOut]:
    """The authors whose published works readers like most, a hundred at most."""
    found = await service.top_authors(session, viewer, limit)
    return [TopAuthorOut.ranked(*row) for row in found]
