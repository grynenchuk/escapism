"""API shapes for a community's chat. Apart from `schemas`, which events import: a message is the social
module's shape, and that one imports events."""

import uuid
from datetime import datetime

from pydantic import Field

from app.api.schemas import In
from app.modules.publications.schemas import AuthorOut
from app.modules.social.schemas import MessageOut


class TopicCreate(In):
    title: str = Field(min_length=1, max_length=80)


class TopicOut(In):
    id: uuid.UUID
    title: str
    last_message: str | None
    last_author: str | None
    last_message_at: datetime | None
    unread: int = 0


class ChatMessageOut(MessageOut):
    author: AuthorOut
    can_delete: bool


class GroupChatOut(In):
    """A community chat as one line of the list of someone's chats."""

    slug: str
    name: str
    avatar_url: str | None
    topics: int
    last_message: str | None
    last_author: str | None
    last_message_at: datetime | None
    # Messages of others, in all of its threads, that the member has not read.
    unread: int
    # The thread with the most to read, to open the chat on.
    unread_topic_id: uuid.UUID | None
