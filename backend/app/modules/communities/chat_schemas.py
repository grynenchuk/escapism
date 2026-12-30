"""API shapes for a community's chat. Apart from `schemas`, which events import: a message is the social
module's shape, and that one imports events."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.api.schemas import In
from app.modules.communities.models import MemberRole
from app.modules.publications.schemas import AuthorOut
from app.modules.social.schemas import MessageOut


class TopicCreate(In):
    title: str = Field(min_length=1, max_length=80)


class TopicUpdate(In):
    """A field that is left out stays as it is."""

    title: str | None = Field(default=None, min_length=1, max_length=80)
    staff_only: bool | None = None


class MuteIn(In):
    hours: Literal[1, 24, 168]


class TopicOut(In):
    id: uuid.UUID
    title: str
    last_message: str | None
    last_author: str | None
    last_message_at: datetime | None
    unread: int = 0
    # Until when the member has read it, or since when they are here; null for a thread just made.
    read_until: datetime | None = None
    # Only the staff write in it.
    staff_only: bool = False
    can_write: bool = True
    # Until when this member was asked to keep silent, in every thread.
    muted_until: datetime | None = None


class ChatMessageOut(MessageOut):
    author: AuthorOut
    can_delete: bool
    # The writer's place in the community now; null for whoever has left it.
    role: MemberRole | None = None
    pinned: bool = False
    can_pin: bool = False
    # The reader may ask the writer to keep silent for a while.
    can_mute: bool = False
    # The writer was asked to; told only to those who can lift it.
    muted: bool = False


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
