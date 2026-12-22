"""The author's plot map, kept next to the book it plans."""

import uuid

from fastapi import APIRouter, Response, status

from app.api.dependencies import SessionDep, UserDep
from app.modules.publications import outline
from app.modules.publications.outline_schemas import OutlineEdit, OutlineIn, OutlineMove, OutlineOut

router = APIRouter(tags=["publishing"])


@router.get("/me/works/{work_id}/outline")
async def book_outline(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> list[OutlineOut]:
    return [OutlineOut.of(item) for item in await outline.plan(session, user, work_id)]


@router.post("/manage/works/{work_id}/outline", status_code=status.HTTP_201_CREATED)
async def create_outline_node(
    work_id: uuid.UUID, body: OutlineIn, user: UserDep, session: SessionDep
) -> OutlineOut:
    return OutlineOut.of(
        await outline.create(session, user, work_id, body.kind, body.parent_id, body.title, body.summary)
    )


@router.put("/manage/works/{work_id}/outline/{node_id}")
async def update_outline_node(
    work_id: uuid.UUID, node_id: uuid.UUID, body: OutlineEdit, user: UserDep, session: SessionDep
) -> OutlineOut:
    return OutlineOut.of(await outline.update(session, user, work_id, node_id, body.title, body.summary))


@router.post("/manage/works/{work_id}/outline/{node_id}/move")
async def move_outline_node(
    work_id: uuid.UUID, node_id: uuid.UUID, body: OutlineMove, user: UserDep, session: SessionDep
) -> list[OutlineOut]:
    step = -1 if body.direction == "up" else 1
    return [OutlineOut.of(item) for item in await outline.move(session, user, work_id, node_id, step)]


@router.delete("/manage/works/{work_id}/outline/{node_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_outline_node(
    work_id: uuid.UUID, node_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    await outline.delete(session, user, work_id, node_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
