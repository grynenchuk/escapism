"""Linear contests and their results."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.api.schemas import Page
from app.modules.awards.schemas import AwardOut
from app.modules.contests import service
from app.modules.contests.schemas import (
    Ballot,
    ConfirmResults,
    ContestCreate,
    ContestOut,
    ContestPhase,
    ContestUpdate,
    DecisionsOut,
    EntryCreate,
    EntryOut,
    EntryRemoval,
    EntryUpdate,
    ResultsOut,
)

router = APIRouter(tags=["contests"])

Offset = Annotated[int, Query(ge=0)]


@router.get("/contests")
async def contests(
    session: SessionDep,
    viewer: OptionalUserDep,
    phase: ContestPhase | None = None,
    mine: bool = False,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    offset: Offset = 0,
) -> Page[ContestOut]:
    items, total = await service.listing(session, viewer, phase=phase, mine=mine, limit=limit, offset=offset)
    return Page(items=items, total=total)


@router.post("/contests", status_code=status.HTTP_201_CREATED)
async def create_contest(body: ContestCreate, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.create(session, user, body)


@router.get("/contests/{slug}")
async def contest(slug: str, session: SessionDep, viewer: OptionalUserDep) -> ContestOut:
    return await service.get(session, viewer, slug)


@router.patch("/contests/{slug}")
async def update_contest(slug: str, body: ContestUpdate, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.update(session, user, slug, body)


@router.delete("/contests/{slug}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_contest(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.delete(session, user, slug)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/contests/{slug}/publish")
async def publish_contest(slug: str, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.publish(session, user, slug)


@router.post("/contests/{slug}/cancel")
async def cancel_contest(slug: str, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.cancel(session, user, slug)


@router.get("/contests/{slug}/entries")
async def contest_entries(
    slug: str,
    session: SessionDep,
    viewer: OptionalUserDep,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Offset = 0,
) -> Page[EntryOut]:
    items, total = await service.entries(session, viewer, slug, limit, offset)
    return Page(items=items, total=total)


@router.post("/contests/{slug}/entries", status_code=status.HTTP_201_CREATED)
async def add_entry(slug: str, body: EntryCreate, user: UserDep, session: SessionDep) -> EntryOut:
    return await service.add_entry(session, user, slug, body)


@router.patch("/contests/{slug}/entries/{entry_id}")
async def update_entry(
    slug: str, entry_id: uuid.UUID, body: EntryUpdate, user: UserDep, session: SessionDep
) -> EntryOut:
    return await service.update_entry(session, user, slug, entry_id, body)


@router.delete("/contests/{slug}/entries/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_entry(
    slug: str, entry_id: uuid.UUID, user: UserDep, session: SessionDep, body: EntryRemoval | None = None
) -> Response:
    await service.remove_entry(session, user, slug, entry_id, body.reason if body else "")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/contests/{slug}/ballot")
async def cast_ballot(slug: str, body: Ballot, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.vote(session, user, slug, body)


@router.get("/contests/{slug}/results")
async def contest_results(slug: str, session: SessionDep, viewer: OptionalUserDep) -> ResultsOut:
    return await service.results(session, viewer, slug)


@router.get("/contests/{slug}/decisions")
async def contest_decisions(slug: str, user: UserDep, session: SessionDep) -> DecisionsOut:
    return await service.decisions(session, user, slug)


@router.post("/contests/{slug}/confirm", status_code=status.HTTP_204_NO_CONTENT)
async def confirm_results(slug: str, body: ConfirmResults, user: UserDep, session: SessionDep) -> Response:
    await service.confirm(session, user, slug, body)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/contests/{slug}/awards")
async def contest_awards(slug: str, session: SessionDep, viewer: OptionalUserDep) -> list[AwardOut]:
    return await service.official(session, viewer, slug)
