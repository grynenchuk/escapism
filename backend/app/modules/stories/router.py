"""Community story feed and publishing actions."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.dependencies import SessionDep, UserDep
from app.modules.stories import service
from app.modules.stories.schemas import StoryCreate, StoryOut

router = APIRouter()


@router.get("/stories", tags=["community"])
async def stories(
    session: SessionDep,
    user: UserDep,
    limit: Annotated[int, Query(ge=1, le=50)] = 30,
) -> list[StoryOut]:
    rows = await service.active(session, limit)
    return [StoryOut.of(row, row.user_id == user.id) for row in rows]


@router.post("/stories", status_code=status.HTTP_201_CREATED, tags=["community"])
async def create_story(body: StoryCreate, user: UserDep, session: SessionDep) -> StoryOut:
    row = await service.create(session, user, body.work_slug, body.caption)
    return StoryOut.of(row, True)


@router.delete("/stories/{story_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["community"])
async def delete_story(story_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.delete(session, user, story_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
