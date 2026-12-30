"""API shapes for posts, notifications and conversations."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import AwareDatetime, ConfigDict, Field

from app.api.schemas import In
from app.core.sounds import MAX_SECONDS
from app.modules.contests.schemas import ContestSummary
from app.modules.events.schemas import WebAddress
from app.modules.media.schemas import MediaOut
from app.modules.publications.schemas import AuthorOut, WorkCard
from app.modules.social.models import (
    MessageReactionKind,
    NotificationCategory,
    NotificationKind,
    PostKind,
    PostStatus,
    ReactionKind,
)


class VoiceIn(In):
    """A recording uploaded for this post."""

    media_id: uuid.UUID
    seconds: int = Field(ge=1, le=MAX_SECONDS)
    # How loud it is, a digit for each part of it.
    wave: str = Field(pattern=r"^[0-9]{16,64}$")
    caption: str = Field(default="", max_length=80)


class VoiceOut(In):
    id: uuid.UUID
    url: str
    seconds: int
    wave: str
    caption: str


class PostCreate(In):
    """In the common feed a post needs a work or a topic; inside a community or an event it needs neither."""

    body: str = Field("", max_length=5000)
    parent_id: uuid.UUID | None = None
    work_slug: str | None = Field(default=None, max_length=110)
    # The lines of the work the comment is about.
    quote: str | None = Field(default=None, max_length=500)
    # For a discussion of a literary subject rather than one work.
    topic: str | None = Field(default=None, max_length=120)
    kind: PostKind = PostKind.POST
    title: str | None = Field(default=None, max_length=180)
    # A slug. At most one of the two; a reply takes its parent's.
    community: str | None = Field(default=None, max_length=100)
    event: str | None = Field(default=None, max_length=100)
    media_ids: list[uuid.UUID] = Field(default_factory=list, max_length=10)
    voice: VoiceIn | None = None
    link_url: WebAddress | None = None
    status: Literal["draft", "scheduled", "published"] = "published"
    publish_at: AwareDatetime | None = None


class PostUpdate(In):
    """A field that is left out stays as it is. Null clears `title`, `link_url` and `voice`."""

    title: str | None = Field(default=None, max_length=180)
    body: str | None = Field(default=None, max_length=5000)
    link_url: WebAddress | None = None
    media_ids: list[uuid.UUID] | None = Field(default=None, max_length=10)
    voice: VoiceIn | None = None
    status: Literal["draft", "scheduled", "published"] | None = None
    publish_at: AwareDatetime | None = None


class ReactionSet(In):
    kind: ReactionKind


class PostCommunity(In):
    id: uuid.UUID
    slug: str
    name: str


class PostEvent(In):
    id: uuid.UUID
    slug: str
    title: str


class FriendTouch(In):
    author: AuthorOut
    action: Literal["replied", "liked"]


class PostFriends(In):
    """People the viewer follows who answered or reacted: the first few, and how many in all."""

    people: list[FriendTouch]
    count: int


class PostOut(In):
    id: uuid.UUID
    kind: PostKind
    title: str | None
    body: str
    status: PostStatus
    # When it came out; for a draft, when it was begun.
    created_at: datetime
    published_at: datetime | None
    edited_at: datetime | None
    pinned: bool
    author: AuthorOut
    parent_id: uuid.UUID | None
    root_id: uuid.UUID | None
    # Who the post answers, for the "replying to" line.
    reply_to: AuthorOut | None
    community: PostCommunity | None
    event: PostEvent | None
    work: WorkCard | None
    quote: str | None
    topic: str | None
    # The outcome the post tells, as the contest has it now; null on other posts.
    contest: ContestSummary | None = None
    link_url: str | None
    media: list[MediaOut]
    voice: VoiceOut | None = None
    tags: list[str]
    mentions: list[AuthorOut]
    # Every reaction, whatever its kind.
    like_count: int
    reactions: dict[ReactionKind, int]
    my_reaction: ReactionKind | None
    reply_count: int
    liked: bool
    mine: bool
    can_delete: bool
    can_pin: bool
    # Told only in the list of what friends discuss.
    friends: PostFriends | None = None


class FeedPage(In):
    items: list[PostOut]
    # Pass as `before` to get the next, older page; null when there is nothing older.
    next: datetime | None


class ThreadOut(In):
    # From the top of the thread down to the post's parent.
    ancestors: list[PostOut]
    post: PostOut
    replies: list[PostOut]


class NotificationTarget(In):
    """What a gathered notification is about, and where it leads."""

    type: Literal["post", "profile", "community", "event", "contest", "duel", "page"]
    id: uuid.UUID | None
    slug: str | None
    title: str | None


class NotificationPreferenceOut(In):
    category: NotificationCategory
    channel: Literal["in_app"] = "in_app"
    frequency: Literal["instant", "off"]


class NotificationPreferences(In):
    preferences: list[NotificationPreferenceOut] = Field(max_length=20)


class NotificationOut(In):
    id: uuid.UUID
    kind: NotificationKind
    # None when the platform itself says it.
    actor: AuthorOut | None
    # For decisions: what it was about, why, and the address in the application.
    subject: str
    note: str
    link: str | None
    created_at: datetime
    read: bool
    post_id: uuid.UUID | None
    # The start of the post concerned, for context.
    snippet: str | None
    # The work the post discusses, so the notification can lead there.
    work_slug: str | None
    work_title: str | None
    # Notifications about one matter are one entry: the latest few people, and how many in all.
    group_key: str
    actors: list[AuthorOut]
    count: int
    target: NotificationTarget


class CountsOut(In):
    notifications: int
    messages: int
    # Applications that wait for this person in the administration.
    requests: int
    # Complaints and suggestions nobody has taken up, for whoever may.
    complaints: int
    suggestions: int


class ConversationOut(In):
    id: uuid.UUID
    with_: AuthorOut = Field(alias="with", serialization_alias="with")
    last_message: str | None
    last_message_at: datetime | None
    last_mine: bool
    unread: int
    # Until when it was read; null in the list of conversations and before the first look.
    read_until: datetime | None = None

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, populate_by_name=True)


class ConversationOpen(In):
    slug: str = Field(min_length=1, max_length=90)


class MessageCreate(In):
    body: str = Field(min_length=1, max_length=2000)
    # The message being answered; it has to be from the same conversation. Ignored when editing.
    reply_to: uuid.UUID | None = None


class DirectMessageCreate(In):
    """A private message: words, a file uploaded for this conversation, or both."""

    body: str = Field(default="", max_length=2000)
    attachment_id: uuid.UUID | None = None
    # The length of a voice recording.
    seconds: int | None = Field(default=None, ge=1, le=MAX_SECONDS)
    # The message being answered; it has to be from the same conversation.
    reply_to: uuid.UUID | None = None


class AttachmentOut(In):
    kind: Literal["image", "audio"]
    url: str
    width: int | None = None
    height: int | None = None
    seconds: int | None = None


class MessageReactionIn(In):
    # Leave empty to take one's reaction back.
    kind: MessageReactionKind | None = None


class QuoteOut(In):
    id: uuid.UUID
    body: str
    mine: bool
    # Named only in a chat of many people.
    author: str = ""


class MessageReactionOut(In):
    kind: MessageReactionKind
    count: int
    mine: bool


class PostCard(In):
    """A post, a comment or a work whose address a message carries, as much of it as a card shows. Given only
    to those who may read it."""

    # Where it is on the site: /posts/… or /works/…
    path: str
    title: str | None
    text: str
    author: AuthorOut
    # A reply, or words about a work.
    comment: bool
    work_title: str | None
    # The community or the event it was written in.
    place: str | None
    picture: str | None
    # The length of its voice recording.
    seconds: int | None


class MessageOut(In):
    id: uuid.UUID
    body: str
    created_at: datetime
    mine: bool
    edited: bool = False
    # For one's own messages: the other person has opened the conversation since.
    read: bool = False
    reply_to: QuoteOut | None = None
    reactions: list[MessageReactionOut] = Field(default_factory=list)
    # Private messages only; chats of many people have none.
    attachment: AttachmentOut | None = None
    # The first post whose address is in `body`, if the reader may see it.
    post: PostCard | None = None
