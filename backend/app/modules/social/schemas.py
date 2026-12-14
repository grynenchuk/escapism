"""API shapes for posts, notifications and conversations."""

import uuid
from datetime import datetime

from pydantic import ConfigDict, Field

from app.api.schemas import In
from app.modules.publications.schemas import AuthorOut, WorkCard
from app.modules.social.models import NotificationKind


class PostCreate(In):
    body: str = Field(min_length=1, max_length=1000)
    parent_id: uuid.UUID | None = None
    work_slug: str | None = Field(default=None, max_length=110)
    # The lines of the work the comment is about.
    quote: str | None = Field(default=None, max_length=500)
    # For a discussion of a literary subject rather than one work.
    topic: str | None = Field(default=None, max_length=120)


class PostOut(In):
    id: uuid.UUID
    body: str
    created_at: datetime
    author: AuthorOut
    parent_id: uuid.UUID | None
    root_id: uuid.UUID | None
    # Who the post answers, for the "replying to" line.
    reply_to: AuthorOut | None
    work: WorkCard | None
    quote: str | None
    topic: str | None
    like_count: int
    reply_count: int
    liked: bool
    mine: bool


class FeedPage(In):
    items: list[PostOut]
    # Pass as `before` to get the next, older page; null when there is nothing older.
    next: datetime | None


class ThreadOut(In):
    # From the top of the thread down to the post's parent.
    ancestors: list[PostOut]
    post: PostOut
    replies: list[PostOut]


class NotificationOut(In):
    id: uuid.UUID
    kind: NotificationKind
    actor: AuthorOut
    created_at: datetime
    read: bool
    post_id: uuid.UUID | None
    # The start of the post concerned, for context.
    snippet: str | None
    # The work the post discusses, so the notification can lead there.
    work_slug: str | None
    work_title: str | None


class CountsOut(In):
    notifications: int
    messages: int


class ConversationOut(In):
    id: uuid.UUID
    with_: AuthorOut = Field(alias="with", serialization_alias="with")
    last_message: str | None
    last_message_at: datetime | None
    last_mine: bool
    unread: int

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, populate_by_name=True)


class ConversationOpen(In):
    slug: str = Field(min_length=1, max_length=90)


class MessageCreate(In):
    body: str = Field(min_length=1, max_length=2000)


class MessageOut(In):
    id: uuid.UUID
    body: str
    created_at: datetime
    mine: bool
