"""Posts and the feed, notifications, and private conversations."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request, Response, status
from pydantic import Field

from app.api.body import ATTACHMENT_BODY, read_body
from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.api.schemas import In
from app.core.images import MAX_IMAGE
from app.core.sounds import MAX_SOUND
from app.modules.media.schemas import MediaOut
from app.modules.publications.schemas import LikeOut
from app.modules.social import inbox, posts, service
from app.modules.social.models import NotificationKind, PostKind, PostStatus
from app.modules.social.schemas import (
    ConversationOpen,
    ConversationOut,
    CountsOut,
    DirectMessageCreate,
    FeedPage,
    MessageCreate,
    MessageOut,
    MessageReactionIn,
    NotificationKindCount,
    NotificationOut,
    NotificationPreferences,
    PostCreate,
    PostOut,
    PostUpdate,
    ReactionSet,
    ThreadOut,
)

router = APIRouter()

Limit = Annotated[int, Query(ge=1, le=50)]


Before = datetime | None


def _no_content() -> Response:
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/feed", tags=["social"])
async def feed(
    user: UserDep,
    session: SessionDep,
    scope: Literal["all", "following"] = "all",
    before: Before = None,
    limit: Limit = 20,
) -> FeedPage:
    return await posts.feed(session, user, scope == "following", before, limit)


@router.post("/posts", status_code=status.HTTP_201_CREATED, tags=["social"])
async def create_post(body: PostCreate, user: UserDep, session: SessionDep) -> PostOut:
    return await posts.create(session, user, body)


@router.get("/discussions", tags=["social"])
async def discussions(
    user: OptionalUserDep,
    session: SessionDep,
    before: Before = None,
    limit: Limit = 20,
    tag: Annotated[str | None, Query(max_length=50)] = None,
    view: Literal["new", "trending", "friends", "mine"] = "new",
    about: Literal["works", "topics"] | None = None,
    q: Annotated[str, Query(max_length=100)] = "",
) -> FeedPage:
    """Newest first, what gathers attention now, only what people the reader follows took part in, or
    only what the reader took part in. With a tag, `view` and `about` do not apply; a search looks
    through every discussion whatever the `view`."""
    if tag or q.strip() or view == "new":
        return await posts.discussions(session, user, before, limit, tag, about, q)
    if view == "trending":
        return await posts.trending_discussions(session, user, about)
    if user is None:
        return FeedPage(items=[], next=None)
    if view == "mine":
        return await posts.own_discussions(session, user, before, limit, about)
    return await posts.friends_discussions(session, user, before, limit, about)


@router.get("/works/{slug}/discussion", tags=["social"])
async def work_discussion(
    slug: str,
    user: OptionalUserDep,
    session: SessionDep,
    sort: Literal["top", "new"] = "top",
    before: Before = None,
    limit: Limit = 30,
) -> FeedPage:
    return await posts.work_discussion(session, slug, user, sort == "top", before, limit)


@router.get("/communities/{slug}/posts", tags=["social"])
async def community_posts(
    slug: str,
    user: OptionalUserDep,
    session: SessionDep,
    kind: PostKind | None = None,
    before: Before = None,
    limit: Limit = 20,
) -> FeedPage:
    """Pinned posts head the first page."""
    return await posts.community_posts(session, slug, user, kind, before, limit)


@router.get("/events/{slug}/posts", tags=["social"])
async def event_posts(
    slug: str,
    user: OptionalUserDep,
    session: SessionDep,
    kind: PostKind | None = None,
    before: Before = None,
    limit: Limit = 20,
) -> FeedPage:
    """Pinned posts head the first page."""
    return await posts.event_posts(session, slug, user, kind, before, limit)


@router.get("/me/posts", tags=["social"])
async def my_posts(
    user: UserDep,
    session: SessionDep,
    status: Literal["draft", "scheduled", "published"] = "draft",
    before: Before = None,
    limit: Limit = 20,
) -> FeedPage:
    return await posts.own_posts(session, user, PostStatus(status), before, limit)


@router.get("/posts/{post_id}", tags=["social"])
async def thread(post_id: uuid.UUID, user: OptionalUserDep, session: SessionDep) -> ThreadOut:
    return await posts.thread(session, post_id, user)


@router.patch("/posts/{post_id}", tags=["social"])
async def update_post(post_id: uuid.UUID, body: PostUpdate, user: UserDep, session: SessionDep) -> PostOut:
    return await posts.update(session, user, post_id, body)


@router.delete("/posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def delete_post(post_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await posts.remove(session, user, post_id)
    return _no_content()


@router.get("/posts/{post_id}/likes", tags=["social"])
async def post_likers(post_id: uuid.UUID, user: UserDep, session: SessionDep) -> list[LikeOut]:
    return await posts.reactors(session, user, post_id)


@router.put("/posts/{post_id}/like", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def like(post_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await posts.react(session, user, post_id, None)
    return _no_content()


@router.delete("/posts/{post_id}/like", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def unlike(post_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await posts.unreact(session, user, post_id)
    return _no_content()


@router.put("/posts/{post_id}/reaction", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def set_reaction(post_id: uuid.UUID, body: ReactionSet, user: UserDep, session: SessionDep) -> Response:
    await posts.react(session, user, post_id, body.kind)
    return _no_content()


@router.delete("/posts/{post_id}/reaction", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def remove_reaction(post_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await posts.unreact(session, user, post_id)
    return _no_content()


@router.put("/posts/{post_id}/pin", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def pin_post(post_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await posts.pin(session, user, post_id, True)
    return _no_content()


@router.delete("/posts/{post_id}/pin", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def unpin_post(post_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await posts.pin(session, user, post_id, False)
    return _no_content()


@router.get("/authors/{slug}/posts", tags=["social"])
async def author_posts(
    slug: str,
    user: OptionalUserDep,
    session: SessionDep,
    replies: bool = False,
    before: Before = None,
    limit: Limit = 20,
) -> FeedPage:
    return await posts.author_posts(session, slug, user, replies, before, limit)


@router.get("/me/counts", tags=["social"])
async def counts(user: UserDep, session: SessionDep) -> CountsOut:
    return await service.counts(session, user)


@router.get("/notifications", tags=["social"])
async def notifications(
    user: UserDep,
    session: SessionDep,
    before: Before = None,
    unread: bool = False,
    kind: NotificationKind | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 60,
) -> list[NotificationOut]:
    """Gathered, newest first. For the next page pass the last `created_at` as `before`."""
    return await inbox.notifications(session, user, before=before, unread_only=unread, limit=limit, kind=kind)


@router.get("/notifications/kinds", tags=["social"])
async def notification_kinds(user: UserDep, session: SessionDep) -> list[NotificationKindCount]:
    """How many entries of each kind there are in all, whatever the filters of the list."""
    return await inbox.kind_counts(session, user)


@router.get("/me/notification-preferences", tags=["social"])
async def notification_preferences(user: UserDep, session: SessionDep) -> NotificationPreferences:
    return await inbox.preferences(session, user)


@router.put("/me/notification-preferences", tags=["social"])
async def set_notification_preferences(
    body: NotificationPreferences, user: UserDep, session: SessionDep
) -> NotificationPreferences:
    return await inbox.set_preferences(session, user, body)


class ReadNotifications(In):
    # Leave out to mark every notification read.
    ids: list[uuid.UUID] | None = Field(default=None, max_length=200)


@router.post("/notifications/read", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def read_notifications(body: ReadNotifications, user: UserDep, session: SessionDep) -> Response:
    await inbox.mark_read(session, user, body.ids)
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


@router.delete(
    "/conversations/{conversation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["social"],
)
async def delete_conversation(conversation_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    """Deletes the conversation for the person who asks; the other one keeps it."""
    await service.delete_conversation(session, user, conversation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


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
    conversation_id: uuid.UUID, body: DirectMessageCreate, user: UserDep, session: SessionDep
) -> MessageOut:
    return await service.send(
        session, user, conversation_id, body.body, body.reply_to, body.attachment_id, body.seconds
    )


@router.post(
    "/conversations/{conversation_id}/attachments",
    status_code=status.HTTP_201_CREATED,
    tags=["social"],
    openapi_extra=ATTACHMENT_BODY,
)
async def upload_attachment(
    conversation_id: uuid.UUID, request: Request, user: UserDep, session: SessionDep
) -> MediaOut:
    """The body is the file itself: a picture up to 900 KB or a voice recording up to 5 MB. Nobody can
    read it until a message of the conversation carries it."""
    declared = request.headers.get("content-type", "")
    data = await read_body(request, MAX_SOUND if declared.startswith("audio/") else MAX_IMAGE)
    return await service.upload_attachment(session, user, conversation_id, declared, data)


@router.patch("/conversations/{conversation_id}/messages/{message_id}", tags=["social"])
async def edit_message(
    conversation_id: uuid.UUID, message_id: uuid.UUID, body: MessageCreate, user: UserDep, session: SessionDep
) -> MessageOut:
    return await service.edit_message(session, user, conversation_id, message_id, body.body)


@router.delete(
    "/conversations/{conversation_id}/messages/{message_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["social"],
)
async def delete_message(
    conversation_id: uuid.UUID, message_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    await service.delete_message(session, user, conversation_id, message_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/conversations/{conversation_id}/messages/{message_id}/reaction", tags=["social"])
async def react_to_message(
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    body: MessageReactionIn,
    user: UserDep,
    session: SessionDep,
) -> MessageOut:
    return await service.react_to_message(session, user, conversation_id, message_id, body.kind)


@router.post("/conversations/{conversation_id}/read", status_code=status.HTTP_204_NO_CONTENT, tags=["social"])
async def read_conversation(conversation_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.read_conversation(session, user, conversation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
