"""Posts and the feed, notifications, and private conversations."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Response, status
from pydantic import Field

from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.api.schemas import In
from app.modules.social import service
from app.modules.social.schemas import (
    ConversationOpen,
    ConversationOut,
    CountsOut,
    FeedPage,
    MessageCreate,
    MessageOut,
    NotificationOut,
    PostCreate,
    PostOut,
    ThreadOut,
)

router = APIRouter()

Limit = Annotated[int, Query(ge=1, le=50)]


@router.get("/feed", tags=["social"])
async def feed(
    user: UserDep,
    session: SessionDep,
    scope: Literal["all", "following"] = "all",
    before: datetime | None = None,
    limit: Limit = 20,
) -> FeedPage:
    return await service.feed(session, user, scope == "following", before, limit)


@router.post("/posts", status_code=status.HTTP_201_CREATED, tags=["social"])
async def create_post(body: PostCreate, user: UserDep, session: SessionDep) -> PostOut:
    return await service.create(
        session, user, body.body, body.parent_id, body.work_slug, body.quote, body.topic
    )


@router.get("/discussions", tags=["social"])
async def discussions(
    user: OptionalUserDep, session: SessionDep, before: datetime | None = None, limit: Limit = 20
) -> FeedPage:
    return await service.discussions(session, user, before, limit)


@router.get("/works/{slug}/discussion", tags=["social"])
async def work_discussion(
    slug: str,
    user: OptionalUserDep,
    session: SessionDep,
    sort: Literal["top", "new"] = "top",
    before: datetime | None = None,
    limit: Limit = 30,
) -> FeedPage:
    return await service.work_discussion(session, slug, user, sort == "top", before, limit)


@router.get("/posts/{post_id}", tags=["social"])
async def thread(post_id: uuid.UUID, user: OptionalUserDep, session: SessionDep) -> ThreadOut:
    return await service.thread(session, post_id, user)


@router.delete("/posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def delete_post(post_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.remove(session, user, post_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/posts/{post_id}/like", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def like(post_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.like(session, user, post_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/posts/{post_id}/like", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def unlike(post_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.unlike(session, user, post_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/authors/{slug}/posts", tags=["social"])
async def author_posts(
    slug: str,
    user: OptionalUserDep,
    session: SessionDep,
    replies: bool = False,
    before: datetime | None = None,
    limit: Limit = 20,
) -> FeedPage:
    return await service.author_posts(session, slug, user, replies, before, limit)


@router.get("/me/counts", tags=["social"])
async def counts(user: UserDep, session: SessionDep) -> CountsOut:
    return await service.counts(session, user)


@router.get("/notifications", tags=["social"])
async def notifications(
    user: UserDep, session: SessionDep, limit: Annotated[int, Query(ge=1, le=100)] = 60
) -> list[NotificationOut]:
    return await service.notifications(session, user, limit)


class ReadNotifications(In):
    # Leave out to mark every notification read.
    ids: list[uuid.UUID] | None = Field(default=None, max_length=200)


@router.post("/notifications/read", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def read_notifications(body: ReadNotifications, user: UserDep, session: SessionDep) -> Response:
    await service.read_notifications(session, user, body.ids)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/conversations", tags=["social"])
async def conversations(user: UserDep, session: SessionDep) -> list[ConversationOut]:
    return await service.conversations(session, user)


@router.post("/conversations", tags=["social"])
async def open_conversation(body: ConversationOpen, user: UserDep, session: SessionDep) -> ConversationOut:
    return await service.open_with(session, user, body.slug)


@router.get("/conversations/{conversation_id}", tags=["social"])
async def conversation(conversation_id: uuid.UUID, user: UserDep, session: SessionDep) -> ConversationOut:
    return await service.conversation_head(session, user, conversation_id)


@router.get("/conversations/{conversation_id}/messages", tags=["social"])
async def messages(
    conversation_id: uuid.UUID,
    user: UserDep,
    session: SessionDep,
    before: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[MessageOut]:
    return await service.messages(session, user, conversation_id, before, limit)


@router.post(
    "/conversations/{conversation_id}/messages", status_code=status.HTTP_201_CREATED, tags=["social"]
)
async def send(
    conversation_id: uuid.UUID, body: MessageCreate, user: UserDep, session: SessionDep
) -> MessageOut:
    return await service.send(session, user, conversation_id, body.body)


@router.patch("/conversations/{conversation_id}/messages/{message_id}", tags=["social"])
async def edit_message(
    conversation_id: uuid.UUID, message_id: uuid.UUID, body: MessageCreate, user: UserDep, session: SessionDep
) -> MessageOut:
    return await service.edit_message(session, user, conversation_id, message_id, body.body)


@router.post("/conversations/{conversation_id}/read", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def read_conversation(conversation_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.read_conversation(session, user, conversation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
