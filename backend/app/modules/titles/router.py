"""Administration of titles. Authors see theirs through the honours of their page."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.dependencies import SessionDep, UserDep
from app.api.schemas import Page
from app.modules.titles import service
from app.modules.titles.schemas import (
    Reason,
    TitleGrant,
    TitleHolderOut,
    TitleIn,
    TitleOut,
    TitleUpdate,
    UserTitleOut,
)

router = APIRouter(tags=["titles"], prefix="/admin")


@router.get("/titles")
async def titles(user: UserDep, session: SessionDep) -> list[TitleOut]:
    return await service.listing(session, user)


@router.post("/titles", status_code=status.HTTP_201_CREATED)
async def create_title(body: TitleIn, user: UserDep, session: SessionDep) -> TitleOut:
    return await service.create(session, user, body)


@router.patch("/titles/{title_id}")
async def update_title(
    title_id: uuid.UUID, body: TitleUpdate, user: UserDep, session: SessionDep
) -> TitleOut:
    return await service.update(session, user, title_id, body)


@router.post("/titles/{title_id}/grant", status_code=status.HTTP_201_CREATED)
async def grant_title(
    title_id: uuid.UUID, body: TitleGrant, user: UserDep, session: SessionDep
) -> UserTitleOut:
    return await service.grant(session, user, title_id, body)


@router.get("/user-titles")
async def title_holders(
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[TitleHolderOut]:
    items, total = await service.holders(session, user, limit, offset)
    return Page(items=items, total=total)


@router.post("/user-titles/{grant_id}/revoke", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_title(grant_id: uuid.UUID, body: Reason, user: UserDep, session: SessionDep) -> Response:
    await service.revoke(session, user, grant_id, body.reason)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
