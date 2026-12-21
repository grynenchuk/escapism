"""Duels between authors."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request, status

from app.api import rate_limit
from app.api.dependencies import OptionalUserDep, RedisDep, SessionDep, UserDep
from app.api.schemas import Page
from app.modules.duels import service
from app.modules.duels.schemas import ChallengeIn, DuelOut, DuelTextIn, DuelVoteIn

router = APIRouter(tags=["duels"])


@router.get("/duels")
async def duels(
    session: SessionDep,
    viewer: OptionalUserDep,
    mine: bool = False,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[DuelOut]:
    items, total = await service.listing(session, viewer, mine=mine, limit=limit, offset=offset)
    return Page(items=items, total=total)


@router.post("/duels", status_code=status.HTTP_201_CREATED)
async def challenge(
    body: ChallengeIn, request: Request, user: UserDep, session: SessionDep, redis: RedisDep
) -> DuelOut:
    await rate_limit.check(redis, "duel", rate_limit.client_address(request), str(user.id))
    return await service.challenge(session, user, body)


@router.get("/duels/{duel_id}")
async def duel(duel_id: uuid.UUID, session: SessionDep, viewer: OptionalUserDep) -> DuelOut:
    return await service.get(session, viewer, duel_id)


@router.post("/duels/{duel_id}/accept")
async def accept(duel_id: uuid.UUID, user: UserDep, session: SessionDep) -> DuelOut:
    return await service.answer(session, user, duel_id, accept=True)


@router.post("/duels/{duel_id}/decline")
async def decline(duel_id: uuid.UUID, user: UserDep, session: SessionDep) -> DuelOut:
    return await service.answer(session, user, duel_id, accept=False)


@router.post("/duels/{duel_id}/cancel")
async def cancel(duel_id: uuid.UUID, user: UserDep, session: SessionDep) -> DuelOut:
    return await service.cancel(session, user, duel_id)


@router.put("/duels/{duel_id}/text")
async def submit(duel_id: uuid.UUID, body: DuelTextIn, user: UserDep, session: SessionDep) -> DuelOut:
    return await service.submit(session, user, duel_id, body)


@router.post("/duels/{duel_id}/vote")
async def vote(duel_id: uuid.UUID, body: DuelVoteIn, user: UserDep, session: SessionDep) -> DuelOut:
    return await service.vote(session, user, duel_id, body)
