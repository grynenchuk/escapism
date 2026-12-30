"""The common chat."""

import uuid
from datetime import datetime

from fastapi import APIRouter, Response, status

from app.api.dependencies import SessionDep, UserDep
from app.modules.chatroom import service
from app.modules.chatroom.models import Channel
from app.modules.chatroom.schemas import ChannelRead, ChatroomMessageOut
from app.modules.social.schemas import MessageCreate, MessageReactionIn

router = APIRouter(prefix="/chat", tags=["chat"])


@router.get("/messages")
async def chat_messages(user: UserDep, session: SessionDep) -> list[ChatroomMessageOut]:
    return await service.messages(session, user)


@router.get("/reads")
async def chat_reads(user: UserDep, session: SessionDep) -> dict[Channel, datetime]:
    """Until when each channel is read; empty for whoever has never opened the chat."""
    return await service.reads(session, user)


@router.post("/channels/{channel}/read", status_code=status.HTTP_204_NO_CONTENT)
async def read_chat_channel(
    channel: Channel, body: ChannelRead, user: UserDep, session: SessionDep
) -> Response:
    await service.read(session, user, channel, body.until)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/channels/{channel}/messages", status_code=status.HTTP_201_CREATED)
async def send_chat_message(
    channel: Channel, body: MessageCreate, user: UserDep, session: SessionDep
) -> ChatroomMessageOut:
    return await service.send(session, user, channel, body.body, body.reply_to)


@router.patch("/messages/{message_id}")
async def edit_chat_message(
    message_id: uuid.UUID, body: MessageCreate, user: UserDep, session: SessionDep
) -> ChatroomMessageOut:
    return await service.edit(session, user, message_id, body.body)


@router.delete("/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_chat_message(message_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.remove(session, user, message_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/pins")
async def chat_pins(user: UserDep, session: SessionDep) -> list[ChatroomMessageOut]:
    return await service.pins(session, user)


@router.put("/messages/{message_id}/pin", status_code=status.HTTP_204_NO_CONTENT)
async def pin_chat_message(message_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.pin(session, user, message_id, True)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/messages/{message_id}/pin", status_code=status.HTTP_204_NO_CONTENT)
async def unpin_chat_message(message_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.pin(session, user, message_id, False)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/messages/{message_id}/reaction")
async def react_to_chat_message(
    message_id: uuid.UUID, body: MessageReactionIn, user: UserDep, session: SessionDep
) -> ChatroomMessageOut:
    return await service.react(session, user, message_id, body.kind)
