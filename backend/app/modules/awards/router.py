"""Awards in profiles, and their administration."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.dependencies import SessionDep, UserDep
from app.api.schemas import Page
from app.modules.awards import service
from app.modules.awards.schemas import AwardAdminOut, AwardIn, AwardOut
from app.modules.titles.schemas import Reason

router = APIRouter(tags=["awards"])


@router.get("/authors/{slug}/awards")
async def author_awards(slug: str, session: SessionDep) -> list[AwardOut]:
    return await service.of_author(session, slug)


@router.get("/awards/{award_id}")
async def award(award_id: uuid.UUID, session: SessionDep) -> AwardOut:
    return await service.get(session, award_id)


@router.get("/admin/awards")
async def awards(
    user: UserDep,
    session: SessionDep,
    author: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[AwardAdminOut]:
    items, total = await service.listing(session, user, author, limit, offset)
    return Page(items=items, total=total)


@router.post("/admin/awards", status_code=status.HTTP_201_CREATED)
async def grant_award(body: AwardIn, user: UserDep, session: SessionDep) -> AwardOut:
    return await service.grant(session, user, body)


@router.post("/admin/awards/{award_id}/revoke", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_award(award_id: uuid.UUID, body: Reason, user: UserDep, session: SessionDep) -> Response:
    await service.revoke(session, user, award_id, body.reason)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
