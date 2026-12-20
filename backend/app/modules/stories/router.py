"""Community story feed and publishing actions."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request, Response, status

from app.api import rate_limit
from app.api.dependencies import RedisDep, SessionDep, UserDep
from app.modules.stories import service
from app.modules.stories.schemas import StoryCommentCreate, StoryCommentOut, StoryCreate, StoryOut

router = APIRouter()


@router.get("/stories", tags=["community"])
async def stories(
    session: SessionDep,
    user: UserDep,
    limit: Annotated[int, Query(ge=1, le=50)] = 30,
) -> list[StoryOut]:
    rows = await service.active(session, limit)
    likes, liked, comments = await service.reactions(session, user, rows)
    return [
        StoryOut.of(
            row, row.user_id == user.id, likes.get(row.id, 0), row.id in liked, comments.get(row.id, 0)
        )
        for row in rows
    ]


@router.post("/stories", status_code=status.HTTP_201_CREATED, tags=["community"])
async def create_story(body: StoryCreate, user: UserDep, session: SessionDep) -> StoryOut:
    row = await service.create(session, user, body.work_slug, body.caption)
    return StoryOut.of(row, True)


@router.delete("/stories/{story_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["community"])
async def delete_story(story_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.delete(session, user, story_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/stories/{story_id}/like", status_code=status.HTTP_204_NO_CONTENT, tags=["community"])
async def like_story(story_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.like(session, user, story_id, True)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/stories/{story_id}/like", status_code=status.HTTP_204_NO_CONTENT, tags=["community"])
async def unlike_story(story_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.like(session, user, story_id, False)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/stories/{story_id}/comments", tags=["community"])
async def story_comments(story_id: uuid.UUID, user: UserDep, session: SessionDep) -> list[StoryCommentOut]:
    return [StoryCommentOut.of(item, own) for item, own in await service.comments(session, user, story_id)]


@router.post("/stories/{story_id}/comments", status_code=status.HTTP_201_CREATED, tags=["community"])
async def comment_story(
    story_id: uuid.UUID,
    body: StoryCommentCreate,
    request: Request,
    user: UserDep,
    session: SessionDep,
    redis: RedisDep,
) -> StoryCommentOut:
    await rate_limit.check(redis, "comment", rate_limit.client_address(request), str(user.id))
    return StoryCommentOut.of(await service.comment(session, user, story_id, body.body), True)


@router.delete(
    "/stories/{story_id}/comments/{comment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["community"],
)
async def delete_story_comment(
    story_id: uuid.UUID, comment_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    await service.delete_comment(session, user, story_id, comment_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
