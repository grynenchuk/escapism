"""The author's notebook."""

import uuid

from fastapi import APIRouter, Response, status

from app.api.dependencies import SessionDep, UserDep
from app.modules.publications import notes
from app.modules.publications.note_schemas import NoteIn, NoteOut

router = APIRouter(tags=["publishing"])


@router.get("/me/notes")
async def my_notes(user: UserDep, session: SessionDep) -> list[NoteOut]:
    return [NoteOut.of(item) for item in await notes.notebook(session, user)]


@router.post("/manage/notes", status_code=status.HTTP_201_CREATED)
async def create_note(body: NoteIn, user: UserDep, session: SessionDep) -> NoteOut:
    return NoteOut.of(await notes.create(session, user, body.model_dump()))


@router.put("/manage/notes/{note_id}")
async def update_note(note_id: uuid.UUID, body: NoteIn, user: UserDep, session: SessionDep) -> NoteOut:
    return NoteOut.of(await notes.update(session, user, note_id, body.model_dump()))


@router.delete("/manage/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(note_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await notes.delete(session, user, note_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
