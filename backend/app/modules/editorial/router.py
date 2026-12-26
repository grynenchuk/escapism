"""The editors' notes and proposed versions of works."""

import uuid

from fastapi import APIRouter, status

from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.modules.editorial import schemas, service

router = APIRouter()

NO_CONTENT = status.HTTP_204_NO_CONTENT


@router.get("/works/{slug}/editorial", tags=["editorial"])
async def work_editorial(slug: str, session: SessionDep, viewer: OptionalUserDep) -> schemas.EditorialOut:
    return await service.shown(session, viewer, slug)


@router.post("/works/{slug}/editorial/notes", status_code=NO_CONTENT, tags=["editorial"])
async def add_editorial_note(
    slug: str, body: schemas.EditorialNoteIn, user: UserDep, session: SessionDep
) -> None:
    await service.add_note(session, user, slug, body)


@router.delete("/editorial/notes/{note_id}", status_code=NO_CONTENT, tags=["editorial"])
async def remove_editorial_note(note_id: uuid.UUID, user: UserDep, session: SessionDep) -> None:
    await service.remove_note(session, user, note_id)


@router.put("/works/{slug}/editorial/proposal", status_code=NO_CONTENT, tags=["editorial"])
async def propose_version(slug: str, body: schemas.ProposalIn, user: UserDep, session: SessionDep) -> None:
    await service.propose(session, user, slug, body)


@router.post("/works/{slug}/editorial/proposal/{proposal_id}", status_code=NO_CONTENT, tags=["editorial"])
async def decide_version(
    slug: str, proposal_id: uuid.UUID, body: schemas.ProposalDecision, user: UserDep, session: SessionDep
) -> None:
    await service.decide(session, user, slug, proposal_id, body.accept)
