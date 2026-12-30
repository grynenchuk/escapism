"""The chat of a community."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.dependencies import SessionDep, UserDep
from app.modules.communities import chat
from app.modules.communities.chat_schemas import (
    ChatMessageOut,
    GroupChatOut,
    MuteIn,
    TopicCreate,
    TopicOut,
    TopicUpdate,
)
from app.modules.publications.schemas import AuthorOut
from app.modules.social.schemas import MessageCreate, MessageReactionIn

router = APIRouter(prefix="/communities/{slug}/topics", tags=["communities"])
me_router = APIRouter(tags=["communities"])


@me_router.get("/me/group-chats")
async def group_chats(user: UserDep, session: SessionDep) -> list[GroupChatOut]:
    """The chats of the communities one belongs to, with what is unread in each."""
    return await chat.group_chats(session, user)


@me_router.put("/communities/{slug}/mutes/{user_slug}", status_code=status.HTTP_204_NO_CONTENT)
async def mute_member(
    slug: str, user_slug: str, body: MuteIn, user: UserDep, session: SessionDep
) -> Response:
    """Whoever is muted reads the chat of the community and does not write in it."""
    await chat.mute(session, user, slug, user_slug, body.hours)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@me_router.delete("/communities/{slug}/mutes/{user_slug}", status_code=status.HTTP_204_NO_CONTENT)
async def unmute_member(slug: str, user_slug: str, user: UserDep, session: SessionDep) -> Response:
    await chat.mute(session, user, slug, user_slug, None)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("")
async def topics(slug: str, user: UserDep, session: SessionDep) -> list[TopicOut]:
    return await chat.topics(session, user, slug)


@router.get("/mentionable")
async def mentionable(
    slug: str, user: UserDep, session: SessionDep, q: Annotated[str, Query(max_length=60)] = ""
) -> list[AuthorOut]:
    return await chat.mentionable(session, user, slug, q)


@router.post("", status_code=status.HTTP_201_CREATED)
async def add_topic(slug: str, body: TopicCreate, user: UserDep, session: SessionDep) -> TopicOut:
    return await chat.add_topic(session, user, slug, body.title)


@router.patch("/{topic_id}", status_code=status.HTTP_204_NO_CONTENT)
async def update_topic(
    slug: str, topic_id: uuid.UUID, body: TopicUpdate, user: UserDep, session: SessionDep
) -> Response:
    await chat.update_topic(session, user, slug, topic_id, body)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{topic_id}/pins")
async def topic_pins(
    slug: str, topic_id: uuid.UUID, user: UserDep, session: SessionDep
) -> list[ChatMessageOut]:
    return await chat.pins(session, user, slug, topic_id)


@router.put("/{topic_id}/messages/{message_id}/pin", status_code=status.HTTP_204_NO_CONTENT)
async def pin_topic_message(
    slug: str, topic_id: uuid.UUID, message_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    await chat.pin(session, user, slug, topic_id, message_id, True)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/{topic_id}/messages/{message_id}/pin", status_code=status.HTTP_204_NO_CONTENT)
async def unpin_topic_message(
    slug: str, topic_id: uuid.UUID, message_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    await chat.pin(session, user, slug, topic_id, message_id, False)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/{topic_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_topic(slug: str, topic_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await chat.delete_topic(session, user, slug, topic_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{topic_id}/messages")
async def topic_messages(
    slug: str,
    topic_id: uuid.UUID,
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 100,
) -> list[ChatMessageOut]:
    return await chat.messages(session, user, slug, topic_id, limit)


@router.post("/{topic_id}/read", status_code=status.HTTP_204_NO_CONTENT)
async def read_topic(slug: str, topic_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await chat.read_topic(session, user, slug, topic_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{topic_id}/messages", status_code=status.HTTP_201_CREATED)
async def send_to_topic(
    slug: str, topic_id: uuid.UUID, body: MessageCreate, user: UserDep, session: SessionDep
) -> ChatMessageOut:
    return await chat.send(session, user, slug, topic_id, body.body, body.reply_to)


@router.patch("/{topic_id}/messages/{message_id}")
async def edit_topic_message(
    slug: str,
    topic_id: uuid.UUID,
    message_id: uuid.UUID,
    body: MessageCreate,
    user: UserDep,
    session: SessionDep,
) -> ChatMessageOut:
    return await chat.edit(session, user, slug, topic_id, message_id, body.body)


@router.delete("/{topic_id}/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_topic_message(
    slug: str, topic_id: uuid.UUID, message_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    await chat.remove(session, user, slug, topic_id, message_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{topic_id}/messages/{message_id}/reaction")
async def react_to_topic_message(
    slug: str,
    topic_id: uuid.UUID,
    message_id: uuid.UUID,
    body: MessageReactionIn,
    user: UserDep,
    session: SessionDep,
) -> ChatMessageOut:
    return await chat.react(session, user, slug, topic_id, message_id, body.kind)
