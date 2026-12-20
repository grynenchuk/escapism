"""Contests: what runs now, taking part, and results."""

import uuid

from fastapi import APIRouter, status

from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.modules.contests import service
from app.modules.contests.schemas import (
    ContestCreate,
    ContestOut,
    EntryCreate,
    ResultsIn,
    ScoreIn,
    VoteIn,
)

router = APIRouter()


@router.get("/contests", tags=["community"])
async def contests(user: OptionalUserDep, session: SessionDep) -> list[ContestOut]:
    return await service.listing(session, user)


@router.post("/contests", status_code=status.HTTP_201_CREATED, tags=["community"])
async def create_contest(body: ContestCreate, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.create(session, user, body)


@router.put("/contests/{contest_id}/entry", tags=["community"])
async def enter_contest(
    contest_id: uuid.UUID, body: EntryCreate, user: UserDep, session: SessionDep
) -> ContestOut:
    return await service.enter(session, user, contest_id, body.work_slug)


@router.delete("/contests/{contest_id}/entry", tags=["community"])
async def leave_contest(contest_id: uuid.UUID, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.withdraw(session, user, contest_id)


@router.post("/contests/{contest_id}/results", tags=["community"])
async def publish_results(
    contest_id: uuid.UUID, body: ResultsIn, user: UserDep, session: SessionDep
) -> ContestOut:
    return await service.finish(session, user, contest_id, body.places)


@router.put("/contests/{contest_id}/judges/{slug}", tags=["community"])
async def add_judge(contest_id: uuid.UUID, slug: str, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.set_judge(session, user, contest_id, slug, True)


@router.delete("/contests/{contest_id}/judges/{slug}", tags=["community"])
async def remove_judge(contest_id: uuid.UUID, slug: str, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.set_judge(session, user, contest_id, slug, False)


@router.put("/contests/{contest_id}/entries/{entry_id}/score", tags=["community"])
async def score_entry(
    contest_id: uuid.UUID, entry_id: uuid.UUID, body: ScoreIn, user: UserDep, session: SessionDep
) -> ContestOut:
    return await service.score(session, user, contest_id, entry_id, body.score)


@router.put("/contests/{contest_id}/vote", tags=["community"])
async def vote_entry(contest_id: uuid.UUID, body: VoteIn, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.vote(session, user, contest_id, body.entry_id)
