"""The story feed, and making, changing and removing stories."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api import rate_limit
from app.api.body import IMAGE_BODY, read_body
from app.api.dependencies import RedisDep, SessionDep, UserDep
from app.core import videos
from app.core.errors import Invalid
from app.core.images import MAX_IMAGE
from app.modules.media import service as media
from app.modules.media.models import MediaPurpose
from app.modules.media.schemas import MediaOut
from app.modules.publications.schemas import AuthorOut
from app.modules.social.models import Post
from app.modules.stories import service
from app.modules.stories.models import Story
from app.modules.stories.schemas import (
    StoryCommentCreate,
    StoryCommentOut,
    StoryCreate,
    StoryOut,
    StoryPost,
    StoryUpdate,
    StoryViewerOut,
    StoryViewsOut,
)
from app.modules.users.models import User

router = APIRouter()

FILE_BODY: dict[str, Any] = {
    "requestBody": {
        "required": True,
        "content": {
            **IMAGE_BODY["requestBody"]["content"],
            **{name: {"schema": {"type": "string", "format": "binary"}} for name in videos.TYPES},
        },
    }
}


def _card(post: Post) -> StoryPost:
    return StoryPost(
        id=post.id,
        title=post.title or post.topic,
        # A card holds a few lines; the rest is read where it was written.
        text=post.body[:600],
        author=AuthorOut.of(post.author),
        comment=post.parent_id is not None or post.work_id is not None,
        work_title=post.work.title if post.work and post.work.published_at else None,
    )


async def _out(session: AsyncSession, user: User, rows: list[Story]) -> list[StoryOut]:
    likes, liked, comments = await service.reactions(session, user, rows)
    editable, removable = await service.rights(session, user, rows)
    names = await service.community_names(session, rows)
    posts = await service.posts_on(session, rows)
    seen = await service.seen(session, user, rows)
    views = await service.view_counts(session, rows, editable)
    return [
        StoryOut.of(
            row,
            community=names.get(row.community_id) if row.community_id else None,
            post=_card(posts[row.post_id]) if row.post_id in posts else None,
            can_edit=row.id in editable,
            can_delete=row.id in removable,
            seen=row.id in seen,
            likes=likes.get(row.id, 0),
            liked=row.id in liked,
            comments=comments.get(row.id, 0),
            views=views.get(row.id),
        )
        for row in rows
    ]


@router.get("/stories", tags=["community"])
async def stories(
    session: SessionDep,
    user: UserDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
    community: Annotated[str | None, Query(max_length=110)] = None,
    author: Annotated[str | None, Query(max_length=110)] = None,
) -> list[StoryOut]:
    return await _out(session, user, await service.active(session, user, limit, community, author))


# Closed for now: videos are heavy for the server. Stories already published with one still play.
VIDEO_UPLOADS = False


@router.post(
    "/stories/media", status_code=status.HTTP_201_CREATED, tags=["community"], openapi_extra=FILE_BODY
)
async def upload_story_file(request: Request, user: UserDep, session: SessionDep) -> MediaOut:
    """The body is the file itself: JPEG, PNG or WEBP up to 900 KB. Videos (MP4 or WebM up to 15 MB) are
    refused while `VIDEO_UPLOADS` is off."""
    declared = request.headers.get("content-type", "")
    if declared.startswith("video/") and not VIDEO_UPLOADS:
        raise Invalid("До історії можна додати лише фото: JPEG, PNG або WebP.", "video_off")
    limit = videos.MAX_VIDEO if declared.startswith("video/") else MAX_IMAGE
    data = await read_body(request, limit)
    return await media.upload(session, user, declared, data, MediaPurpose.STORY)


@router.post("/stories", status_code=status.HTTP_201_CREATED, tags=["community"])
async def create_story(body: StoryCreate, user: UserDep, session: SessionDep) -> StoryOut:
    row = await service.create(session, user, body)
    return (await _out(session, user, [row]))[0]


@router.patch("/stories/{story_id}", tags=["community"])
async def update_story(
    story_id: uuid.UUID, body: StoryUpdate, user: UserDep, session: SessionDep
) -> StoryOut:
    row = await service.update(session, user, story_id, body)
    return (await _out(session, user, [row]))[0]


@router.delete("/stories/{story_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["community"])
async def delete_story(story_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.delete(session, user, story_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/stories/{story_id}/view", status_code=status.HTTP_204_NO_CONTENT, tags=["community"])
async def view_story(story_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.view(session, user, story_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/stories/{story_id}/views", tags=["community"])
async def story_views(story_id: uuid.UUID, user: UserDep, session: SessionDep) -> StoryViewsOut:
    rows, closed = await service.viewers(session, user, story_id)
    return StoryViewsOut(
        viewers=[
            StoryViewerOut(author=AuthorOut.of(profile), viewed_at=at, liked=liked)
            for profile, at, liked in rows
        ],
        closed=closed,
    )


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
