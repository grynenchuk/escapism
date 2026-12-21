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


class ChatMessageOut(MessageOut):
    author: AuthorOut
    can_delete: bool
