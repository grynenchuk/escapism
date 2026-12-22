"""An author's notebook. Every page is private: it is found only by its owner."""

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.modules.publications.models import Note
from app.modules.publications.repository import PublicationRepository
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

MAX_NOTES = 500


def _repository(session: AsyncSession, user: User) -> PublicationRepository:
    require(permissions_of(user), Permission.WORK_CREATE)
    return PublicationRepository(session)


async def _own(repository: PublicationRepository, user: User, note_id: uuid.UUID) -> Note:
    note = await repository.note_of(note_id, user.id)
    if note is None:
        raise NotFound("Нотатку не знайдено.")
    return note


async def notebook(session: AsyncSession, user: User) -> list[Note]:
    return await _repository(session, user).notes_of(user.id)


async def create(session: AsyncSession, user: User, fields: dict[str, Any]) -> Note:
    repository = _repository(session, user)
    if await repository.note_count(user.id) >= MAX_NOTES:
        raise Conflict("У нотатнику вже забагато записів.", "too_many_notes")
    note = Note(author_id=user.id, **fields)
    repository.add_note(note)
    await session.commit()
    await session.refresh(note)
    return note


async def update(session: AsyncSession, user: User, note_id: uuid.UUID, fields: dict[str, Any]) -> Note:
    repository = _repository(session, user)
    note = await _own(repository, user, note_id)
    for name, value in fields.items():
        setattr(note, name, value)
    await session.commit()
    await session.refresh(note)
    return note


async def delete(session: AsyncSession, user: User, note_id: uuid.UUID) -> None:
    repository = _repository(session, user)
    await repository.delete_note(await _own(repository, user, note_id))
    await session.commit()
