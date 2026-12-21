"""The author's character cards, kept next to the book they belong to."""

import uuid

from fastapi import APIRouter, Response, status

from app.api.dependencies import SessionDep, UserDep
from app.modules.publications import characters
from app.modules.publications.character_schemas import (
    CharacterBoard,
    CharacterIn,
    CharacterLinkIn,
    CharacterLinkOut,
    CharacterOut,
)

router = APIRouter(tags=["publishing"])


@router.get("/me/works/{work_id}/characters")
async def character_board(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> CharacterBoard:
    people, links = await characters.board(session, user, work_id)
    return CharacterBoard(
        characters=[CharacterOut.of(item) for item in people],
        links=[CharacterLinkOut.of(item) for item in links],
    )


@router.post("/manage/works/{work_id}/characters", status_code=status.HTTP_201_CREATED)
async def create_character(
    work_id: uuid.UUID, body: CharacterIn, user: UserDep, session: SessionDep
) -> CharacterOut:
    return CharacterOut.of(await characters.create(session, user, work_id, body.model_dump()))


@router.put("/manage/works/{work_id}/characters/{character_id}")
async def update_character(
    work_id: uuid.UUID, character_id: uuid.UUID, body: CharacterIn, user: UserDep, session: SessionDep
) -> CharacterOut:
    return CharacterOut.of(await characters.update(session, user, work_id, character_id, body.model_dump()))


@router.delete("/manage/works/{work_id}/characters/{character_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_character(
    work_id: uuid.UUID, character_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    await characters.delete(session, user, work_id, character_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/manage/works/{work_id}/character-links", status_code=status.HTTP_201_CREATED)
async def create_link(
    work_id: uuid.UUID, body: CharacterLinkIn, user: UserDep, session: SessionDep
) -> CharacterLinkOut:
    return CharacterLinkOut.of(
        await characters.link(session, user, work_id, body.from_id, body.to_id, body.relation)
    )


@router.delete("/manage/works/{work_id}/character-links/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_link(work_id: uuid.UUID, link_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await characters.unlink(session, user, work_id, link_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
