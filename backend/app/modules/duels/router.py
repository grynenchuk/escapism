"""Duels between authors, their ranking and the themes of the week."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request, status

from app.api import rate_limit
from app.api.dependencies import OptionalUserDep, RedisDep, SessionDep, UserDep
from app.api.schemas import Page
from app.modules.duels import calls, service, weekly
from app.modules.duels.schemas import (
    AcceptIn,
    AnswerIn,
    CallIn,
    CallOut,
    ChallengeIn,
    DuelOut,
    DuelTextIn,
    DuelVoteIn,
    MemberIn,
    RankingOut,
    RankingPeriod,
    ThemeDetail,
    ThemeIn,
    ThemeOut,
    ThemesOut,
    VotersOut,
)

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


@router.get("/duels/calls")
async def open_calls(session: SessionDep, viewer: OptionalUserDep) -> list[CallOut]:
    """Challenges to anyone that still wait for a rival."""
    return await calls.waiting(session, viewer)


@router.post("/duels/calls", status_code=status.HTTP_201_CREATED)
async def call_anyone(
    body: CallIn, request: Request, user: UserDep, session: SessionDep, redis: RedisDep
) -> CallOut:
    await rate_limit.check(redis, "duel", rate_limit.client_address(request), str(user.id))
    return await calls.open_call(session, user, body)


@router.post("/duels/calls/{call_id}/accept")
async def answer_call(
    call_id: uuid.UUID, user: UserDep, session: SessionDep, body: AnswerIn | None = None
) -> DuelOut:
    """A text sent along is the rival's: the duel goes straight to the readers."""
    return await calls.answer(session, user, call_id, body or AnswerIn())


@router.delete("/duels/calls/{call_id}", status_code=status.HTTP_204_NO_CONTENT)
async def take_call_back(call_id: uuid.UUID, user: UserDep, session: SessionDep) -> None:
    await calls.take_back(session, user, call_id)


@router.get("/duels/ranking")
async def ranking(
    session: SessionDep, viewer: OptionalUserDep, period: RankingPeriod = "month"
) -> RankingOut:
    return await service.ranking(session, viewer, period)


@router.get("/duels/themes")
async def themes(session: SessionDep, viewer: OptionalUserDep) -> ThemesOut:
    return await weekly.overview(session, viewer)


@router.post("/duels/themes", status_code=status.HTTP_201_CREATED)
async def add_theme(body: ThemeIn, user: UserDep, session: SessionDep) -> ThemeOut:
    return await weekly.add(session, user, body)


@router.get("/duels/themes/{theme_id}")
async def theme(theme_id: uuid.UUID, session: SessionDep, viewer: OptionalUserDep) -> ThemeDetail:
    return await weekly.get(session, viewer, theme_id)


@router.delete("/duels/themes/{theme_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_theme(theme_id: uuid.UUID, user: UserDep, session: SessionDep) -> None:
    await weekly.remove(session, user, theme_id)


@router.put("/duels/themes/{theme_id}/entry")
async def write_entry(
    theme_id: uuid.UUID, body: DuelTextIn, user: UserDep, session: SessionDep
) -> ThemeDetail:
    return await weekly.write(session, user, theme_id, body)


@router.delete("/duels/themes/{theme_id}/entries/{slug}")
async def withdraw_entry(theme_id: uuid.UUID, slug: str, user: UserDep, session: SessionDep) -> ThemeDetail:
    return await weekly.withdraw(session, user, theme_id, slug)


@router.post("/duels/themes/{theme_id}/vote")
async def vote_entry(
    theme_id: uuid.UUID, body: DuelVoteIn, user: UserDep, session: SessionDep
) -> ThemeDetail:
    return await weekly.vote(session, user, theme_id, body)


@router.get("/duels/{duel_id}")
async def duel(duel_id: uuid.UUID, session: SessionDep, viewer: OptionalUserDep) -> DuelOut:
    return await service.get(session, viewer, duel_id)


@router.post("/duels/{duel_id}/accept")
async def accept(
    duel_id: uuid.UUID, user: UserDep, session: SessionDep, body: AcceptIn | None = None
) -> DuelOut:
    team = body.teammates if body else []
    return await service.answer(session, user, duel_id, accept=True, team=team, reply=body)


@router.post("/duels/{duel_id}/decline")
async def decline(duel_id: uuid.UUID, user: UserDep, session: SessionDep) -> DuelOut:
    return await service.answer(session, user, duel_id, accept=False)


@router.post("/duels/{duel_id}/members")
async def call_member(duel_id: uuid.UUID, body: MemberIn, user: UserDep, session: SessionDep) -> DuelOut:
    return await service.call_member(session, user, duel_id, body)


@router.delete("/duels/{duel_id}/members/{slug}")
async def release_member(duel_id: uuid.UUID, slug: str, user: UserDep, session: SessionDep) -> DuelOut:
    return await service.release_member(session, user, duel_id, slug)


@router.post("/duels/{duel_id}/cancel")
async def cancel(duel_id: uuid.UUID, user: UserDep, session: SessionDep) -> DuelOut:
    return await service.cancel(session, user, duel_id)


@router.put("/duels/{duel_id}/text")
async def submit(duel_id: uuid.UUID, body: DuelTextIn, user: UserDep, session: SessionDep) -> DuelOut:
    return await service.submit(session, user, duel_id, body)


@router.get("/duels/{duel_id}/voters")
async def voters(duel_id: uuid.UUID, user: UserDep, session: SessionDep) -> VotersOut:
    """For a member of the duel: how many voted for their side and, once bought, who."""
    return await service.voters(session, user, duel_id)


@router.post("/duels/{duel_id}/voters")
async def buy_voters(duel_id: uuid.UUID, user: UserDep, session: SessionDep) -> VotersOut:
    return await service.buy_voters(session, user, duel_id)


@router.post("/duels/{duel_id}/vote")
async def vote(duel_id: uuid.UUID, body: DuelVoteIn, user: UserDep, session: SessionDep) -> DuelOut:
    return await service.vote(session, user, duel_id, body)
