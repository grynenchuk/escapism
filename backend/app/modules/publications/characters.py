"""The characters of a book and what they are to each other. Only the book's author sees or changes them."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.modules.publications.models import BookCharacter, CharacterLink, WorkFormat
from app.modules.publications.repository import PublicationRepository
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

MAX_CHARACTERS = 200
MAX_LINKS = 500


async def _book(repository: PublicationRepository, user: User, work_id: uuid.UUID) -> uuid.UUID:
    """The author's own book, locked so that the limits and duplicates are checked one request at a time."""
    require(permissions_of(user), Permission.WORK_CREATE)
    work = await repository.draft_for(work_id, user.id)
    if work is None or work.format != WorkFormat.BOOK:
        raise NotFound("Книжку не знайдено.")
    return work.id


def _find(characters: list[BookCharacter], character_id: uuid.UUID) -> BookCharacter:
    for character in characters:
        if character.id == character_id:
            return character
    raise NotFound("Персонажа не знайдено.")


async def board(
    session: AsyncSession, user: User, work_id: uuid.UUID
) -> tuple[list[BookCharacter], list[CharacterLink]]:
    repository = PublicationRepository(session)
    book = await _book(repository, user, work_id)
    return await repository.characters_of(book), await repository.links_of(book)


async def create(
    session: AsyncSession, user: User, work_id: uuid.UUID, fields: dict[str, str]
) -> BookCharacter:
    repository = PublicationRepository(session)
    book = await _book(repository, user, work_id)
    if len(await repository.characters_of(book)) >= MAX_CHARACTERS:
        raise Conflict("У книжці вже забагато персонажів.", "too_many_characters")
    character = BookCharacter(work_id=book, **fields)
    repository.add_character(character)
    await session.commit()
    await session.refresh(character)
    return character


async def update(
    session: AsyncSession, user: User, work_id: uuid.UUID, character_id: uuid.UUID, fields: dict[str, str]
) -> BookCharacter:
    repository = PublicationRepository(session)
    book = await _book(repository, user, work_id)
    character = _find(await repository.characters_of(book), character_id)
    for name, value in fields.items():
        setattr(character, name, value)
    await session.commit()
    await session.refresh(character)
    return character


async def delete(session: AsyncSession, user: User, work_id: uuid.UUID, character_id: uuid.UUID) -> None:
    repository = PublicationRepository(session)
    book = await _book(repository, user, work_id)
    # The database drops the links of a deleted character with it.
    await repository.delete_character(_find(await repository.characters_of(book), character_id))
    await session.commit()


async def link(
    session: AsyncSession,
    user: User,
    work_id: uuid.UUID,
    from_id: uuid.UUID,
    to_id: uuid.UUID,
    relation: str,
) -> CharacterLink:
    repository = PublicationRepository(session)
    book = await _book(repository, user, work_id)
    if from_id == to_id:
        raise Conflict("Обери двох різних персонажів.", "same_character")
    characters = await repository.characters_of(book)
    _find(characters, from_id)
    _find(characters, to_id)
    links = await repository.links_of(book)
    if len(links) >= MAX_LINKS:
        raise Conflict("У книжці вже забагато зв’язків.", "too_many_links")
    if any((item.from_id, item.to_id, item.relation) == (from_id, to_id, relation) for item in links):
        raise Conflict("Такий зв’язок уже є.", "link_exists")
    made = CharacterLink(work_id=book, from_id=from_id, to_id=to_id, relation=relation)
    repository.add_link(made)
    await session.commit()
    return made


async def unlink(session: AsyncSession, user: User, work_id: uuid.UUID, link_id: uuid.UUID) -> None:
    repository = PublicationRepository(session)
    book = await _book(repository, user, work_id)
    for item in await repository.links_of(book):
        if item.id == link_id:
            await repository.delete_link(item)
            await session.commit()
            return
    raise NotFound("Зв’язок не знайдено.")
