"""The plot map of a book: parts, chapters and subchapters. Only the book's author sees or changes it."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.modules.publications.models import OutlineKind, OutlineNode, WorkFormat
from app.modules.publications.repository import PublicationRepository
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

MAX_NODES = 500

# Which kinds of point may hang under which; None is the top of the map.
PARENTS: dict[OutlineKind, tuple[OutlineKind | None, ...]] = {
    OutlineKind.PART: (None,),
    OutlineKind.CHAPTER: (None, OutlineKind.PART),
    OutlineKind.SUBCHAPTER: (OutlineKind.CHAPTER,),
}


async def _book(repository: PublicationRepository, user: User, work_id: uuid.UUID) -> uuid.UUID:
    """The author's own book, locked so that limits and positions are settled one request at a time."""
    require(permissions_of(user), Permission.WORK_CREATE)
    work = await repository.draft_for(work_id, user.id)
    if work is None or work.format != WorkFormat.BOOK:
        raise NotFound("Книжку не знайдено.")
    return work.id


def _find(nodes: list[OutlineNode], node_id: uuid.UUID) -> OutlineNode:
    for node in nodes:
        if node.id == node_id:
            return node
    raise NotFound("Пункт плану не знайдено.")


async def plan(session: AsyncSession, user: User, work_id: uuid.UUID) -> list[OutlineNode]:
    repository = PublicationRepository(session)
    return await repository.outline_of(await _book(repository, user, work_id))


async def create(
    session: AsyncSession,
    user: User,
    work_id: uuid.UUID,
    kind: OutlineKind,
    parent_id: uuid.UUID | None,
    title: str,
    summary: str,
) -> OutlineNode:
    repository = PublicationRepository(session)
    book = await _book(repository, user, work_id)
    nodes = await repository.outline_of(book)
    if len(nodes) >= MAX_NODES:
        raise Conflict("У плані вже забагато пунктів.", "too_many_nodes")
    parent = None if parent_id is None else _find(nodes, parent_id)
    if (None if parent is None else parent.kind) not in PARENTS[kind]:
        raise Conflict("Сюди такий пункт додати не можна.", "wrong_parent")
    siblings = [node.position for node in nodes if node.parent_id == parent_id]
    node = OutlineNode(
        work_id=book,
        parent_id=parent_id,
        kind=kind,
        title=title,
        summary=summary,
        position=max(siblings, default=-1) + 1,
    )
    repository.add_outline_node(node)
    await session.commit()
    return node


async def update(
    session: AsyncSession, user: User, work_id: uuid.UUID, node_id: uuid.UUID, title: str, summary: str
) -> OutlineNode:
    repository = PublicationRepository(session)
    book = await _book(repository, user, work_id)
    node = _find(await repository.outline_of(book), node_id)
    node.title = title
    node.summary = summary
    await session.commit()
    return node


async def move(
    session: AsyncSession, user: User, work_id: uuid.UUID, node_id: uuid.UUID, step: int
) -> list[OutlineNode]:
    """Swaps a point with its neighbour under the same parent. At either end nothing changes."""
    repository = PublicationRepository(session)
    book = await _book(repository, user, work_id)
    nodes = await repository.outline_of(book)
    node = _find(nodes, node_id)
    siblings = [item for item in nodes if item.parent_id == node.parent_id]
    here = siblings.index(node)
    there = here + step
    if 0 <= there < len(siblings):
        siblings[here], siblings[there] = siblings[there], siblings[here]
        # Numbered afresh, which also closes the gaps that deleted points leave.
        for position, item in enumerate(siblings):
            item.position = position
        await session.commit()
    return await repository.outline_of(book)


async def delete(session: AsyncSession, user: User, work_id: uuid.UUID, node_id: uuid.UUID) -> None:
    repository = PublicationRepository(session)
    book = await _book(repository, user, work_id)
    # The database drops everything nested under it.
    await repository.delete_outline_node(_find(await repository.outline_of(book), node_id))
    await session.commit()
