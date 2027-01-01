"""Stories and who may make, change and remove them.

A story is a person's own, made and managed by that person alone, or a community's, made and managed by
whoever is its owner, administrator or moderator at the moment of asking.
"""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Forbidden, Invalid, NotFound
from app.core.text import mentioned_slugs
from app.modules.audit import service as audit
from app.modules.communities import service as communities
from app.modules.discipline import service as discipline
from app.modules.media import service as media_service
from app.modules.media.models import MediaPurpose
from app.modules.publications import service as publications
from app.modules.shop import service as shop
from app.modules.social.mentions import newly_named
from app.modules.social.models import NotificationKind, Post
from app.modules.social.notify import forget, notify, reword, take_back
from app.modules.stories.models import Story, StoryComment
from app.modules.stories.repository import StoryRepository
from app.modules.stories.schemas import SPECIAL, StoryCreate, StoryUpdate
from app.modules.users.appearance import is_premium
from app.modules.users.models import Profile, User
from app.modules.users.permissions import Permission, permissions_of

LIFETIME = timedelta(hours=24)
# One's own story with Premium; a community's lasts the usual time.
PREMIUM_LIFETIME = timedelta(hours=48)
# How long after expiry a story with a file is kept before both are removed.
KEEP_EXPIRED = timedelta(days=7)


async def active(
    session: AsyncSession,
    viewer: User,
    limit: int = 50,
    community: str | None = None,
    author: str | None = None,
) -> list[Story]:
    community_id = await communities.readable(session, viewer, community) if community else None
    return await StoryRepository(session).active(viewer.id, limit, community_id, author)


async def _manages(session: AsyncSession, user: User, story: Story) -> bool:
    if story.community_id is None:
        return story.user_id == user.id
    _, staff = await communities.standing(session, user.id, story.community_id)
    return staff


def _may_moderate(user: User) -> bool:
    """The site's moderators may take a story down, never change it."""
    return Permission.COMMENT_MODERATE in permissions_of(user)


async def rights(
    session: AsyncSession, viewer: User, stories: Sequence[Story]
) -> tuple[set[uuid.UUID], set[uuid.UUID]]:
    """Which of these stories the viewer may edit, and which delete."""
    staffed: dict[uuid.UUID, bool] = {}
    editable: set[uuid.UUID] = set()
    for story in stories:
        if story.community_id is None:
            allowed = story.user_id == viewer.id
        else:
            if story.community_id not in staffed:
                staffed[story.community_id] = await _manages(session, viewer, story)
            allowed = staffed[story.community_id]
        if allowed:
            editable.add(story.id)
    removable = {story.id for story in stories} if _may_moderate(viewer) else editable
    return editable, removable


async def community_names(
    session: AsyncSession, stories: Sequence[Story]
) -> dict[uuid.UUID, tuple[str, str]]:
    ids = {story.community_id for story in stories if story.community_id}
    return await communities.names(session, ids) if ids else {}


async def seen(session: AsyncSession, viewer: User, stories: Sequence[Story]) -> set[uuid.UUID]:
    return await StoryRepository(session).seen([story.id for story in stories], viewer.id)


async def _staffed_community(session: AsyncSession, user: User, slug: str) -> uuid.UUID:
    community_id = await communities.find_id(session, user, slug)
    if community_id is None:
        raise NotFound("Спільноту не знайдено.")
    _, staff = await communities.standing(session, user.id, community_id)
    if not staff:
        message = "Історії спільноти публікують її власник, адміністратори та модератори."
        raise Forbidden(message, "not_staff")
    return community_id


async def _check_media(
    session: AsyncSession, user: User, media_id: uuid.UUID, repository: StoryRepository
) -> None:
    """Only one's own upload for a story, and each file in one story."""
    found = await media_service.find(session, [media_id])
    media = found[0] if found else None
    if (
        media is None
        or media.owner_id != user.id
        or media.purpose != MediaPurpose.STORY
        or await repository.uses(media_id)
    ):
        raise Invalid("Файл не знайдено: завантаж його ще раз.", "bad_media")


async def _work_id(session: AsyncSession, slug: str) -> uuid.UUID:
    work = await publications.public_work(session, slug)
    if work is None:
        raise NotFound("Опублікований твір не знайдено.")
    return work.id


async def posts_on(session: AsyncSession, stories: Sequence[Story]) -> dict[uuid.UUID, Post]:
    ids = {story.post_id for story in stories if story.post_id}
    return {post.id: post for post in await StoryRepository(session).open_posts(ids)} if ids else {}


async def _check_post(repository: StoryRepository, post_id: uuid.UUID) -> None:
    if not await repository.open_posts({post_id}):
        raise Invalid("Цей допис видно не всім, тому в історію його не додати.", "post_not_open")


def _special(story: Story) -> set[str]:
    """The things of the shop this story uses."""
    used = {("font", item.get("font", "")) for item in story.texts} | {("background", story.background)}
    things = {f"story-{part}-{look}" for part, look in used if look in SPECIAL[part]}
    return things | ({f"story-frame-{story.frame}"} if story.frame else set())


async def _check_owned(session: AsyncSession, user: User, used: set[str]) -> None:
    if missing := await shop.not_owned(session, user, used):
        names = ", ".join(sorted(missing))
        raise Forbidden(f"Спершу відкрий у магазині: {names}.", "not_owned")


def _check_content(story: Story) -> None:
    if not (story.work_id or story.post_id or story.media_id or story.texts):
        raise Invalid("Додай фото, текст, твір або допис.", "empty_story")


async def create(session: AsyncSession, user: User, body: StoryCreate) -> Story:
    await discipline.ensure_may_write(session, user)
    community_id = None
    if body.community_slug is not None:
        community_id = await _staffed_community(session, user, body.community_slug)

    repository = StoryRepository(session)
    if body.media_id is not None:
        await _check_media(session, user, body.media_id, repository)
    if body.post_id is not None:
        await _check_post(repository, body.post_id)
    now = datetime.now(UTC)
    story = Story(
        id=uuid.uuid4(),
        user_id=user.id,
        community_id=community_id,
        work_id=await _work_id(session, body.work_slug) if body.work_slug else None,
        post_id=body.post_id,
        media_id=body.media_id,
        caption=body.caption.strip(),
        texts=[item.model_dump() for item in body.texts],
        background=body.background,
        card=body.card.model_dump() if body.card else None,
        frame=body.frame,
        link=body.link.model_dump() if body.link else None,
        created_at=now,
        expires_at=now
        + (PREMIUM_LIFETIME if community_id is None and is_premium(user.profile.premium_until) else LIFETIME),
    )
    _check_content(story)
    await _check_owned(session, user, _special(story))
    repository.add(story)
    if community_id is not None:
        audit.record(session, user, "story.community_publish", "community", community_id, story.caption)
    await session.flush()
    await _tell_named(repository, story, user)
    await session.commit()
    found = await repository.by_id(story.id)
    assert found is not None
    return found


async def _managed(session: AsyncSession, user: User, story_id: uuid.UUID, *, removing: bool) -> Story:
    repository = StoryRepository(session)
    story = await repository.by_id(story_id)
    if story is not None:
        if await _manages(session, user, story) or (removing and _may_moderate(user)):
            return story
        if await repository.visible(user.id, story_id):
            raise Forbidden("Цією історією керує не ти.", "not_yours")
    raise NotFound("Історію не знайдено.")


async def update(session: AsyncSession, user: User, story_id: uuid.UUID, body: StoryUpdate) -> Story:
    """What a story shows may change; whose it is and how long it lasts may not."""
    story = await _managed(session, user, story_id, removing=False)
    await discipline.ensure_may_write(session, user)
    repository = StoryRepository(session)
    if story.expires_at <= datetime.now(UTC):
        raise NotFound("Історія вже зникла.")
    changes: dict[str, Any] = body.model_dump(exclude_unset=True)
    before, had = _words(story), _special(story)
    replaced = None
    if "media_id" in changes and changes["media_id"] != story.media_id:
        if changes["media_id"] is not None:
            await _check_media(session, user, changes["media_id"], repository)
        replaced = story.media
        story.media_id = changes["media_id"]
    if "work_slug" in changes:
        slug = changes["work_slug"]
        story.work_id = await _work_id(session, slug) if slug else None
    if "post_id" in changes and changes["post_id"] != story.post_id:
        if changes["post_id"] is not None:
            await _check_post(repository, changes["post_id"])
        story.post_id = changes["post_id"]
    if "card" in changes:
        story.card = changes["card"]
    if changes.get("frame") is not None:
        story.frame = changes["frame"]
    if changes.get("caption") is not None:
        story.caption = changes["caption"].strip()
    if changes.get("texts") is not None:
        story.texts = changes["texts"]
    if changes.get("background") is not None:
        story.background = changes["background"]
    if "link" in changes:
        story.link = changes["link"]
    _check_content(story)
    # What the story already had stays, whoever of the community's staff changes the rest.
    await _check_owned(session, user, _special(story) - had)
    story.edited_at = datetime.now(UTC)
    await session.flush()
    if replaced is not None:
        await media_service.discard(session, [replaced])
    if story.community_id is not None:
        audit.record(session, user, "story.community_edit", "community", story.community_id, story.caption)
    if _words(story) != before:
        await reword(session, _mentions(story_id)[0], _words(story))
        await _tell_named(repository, story, user, before)
    await session.commit()
    found = await repository.by_id(story_id)
    assert found is not None
    return found


async def delete(session: AsyncSession, user: User, story_id: uuid.UUID) -> None:
    story = await _managed(session, user, story_id, removing=True)
    moderated = not await _manages(session, user, story)
    media = story.media
    if story.community_id is not None:
        audit.record(session, user, "story.community_delete", "community", story.community_id, story.caption)
    elif moderated:
        audit.record(session, user, "story.moderate_delete", "user", story.user_id, story.caption)
    await forget(session, [*_groups(story_id), *_mentions(story_id)])
    await StoryRepository(session).remove(story)
    if media is not None:
        await media_service.discard(session, [media])
    await session.commit()


async def view(session: AsyncSession, user: User, story_id: uuid.UUID) -> None:
    repository = StoryRepository(session)
    await _visible(repository, user, story_id)
    await repository.view(story_id, user.id)
    await session.commit()


async def view_counts(
    session: AsyncSession, stories: Sequence[Story], managed: set[uuid.UUID]
) -> dict[uuid.UUID, int]:
    """For the stories the viewer manages only: nobody else learns how many looked."""
    own = [story for story in stories if story.id in managed]
    counts = await StoryRepository(session).view_counts(own) if own else {}
    return {story.id: counts.get(story.id, 0) for story in own}


async def viewers(
    session: AsyncSession, user: User, story_id: uuid.UUID
) -> tuple[list[tuple[Profile, datetime | None, bool]], int]:
    """Who saw a story: for those who manage it. The second number is of closed profiles, unnamed."""
    repository = StoryRepository(session)
    story = await _visible(repository, user, story_id)
    if not await _manages(session, user, story):
        raise Forbidden("Перегляди бачить лише той, хто керує історією.", "not_yours")
    return await repository.viewers(story), await repository.closed_viewers(story)


async def purge_expired(session: AsyncSession) -> None:
    """Expired stories with a file go, so that the file can go too. The caller commits."""
    repository = StoryRepository(session)
    for story in await repository.expired_with_media(datetime.now(UTC) - KEEP_EXPIRED, 500):
        await repository.remove(story)


async def may_read_media(session: AsyncSession, viewer: User | None, media_id: uuid.UUID) -> bool:
    """A file of a story one may see, or one's own upload that no story shows yet."""
    if viewer is None:
        return False
    repository = StoryRepository(session)
    if await repository.shows(viewer.id, media_id):
        return True
    found = await media_service.find(session, [media_id])
    return bool(found) and found[0].owner_id == viewer.id and not await repository.uses(media_id)


media_service.register_reader(MediaPurpose.STORY, may_read_media)


async def reactions(
    session: AsyncSession, viewer: User, stories: list[Story]
) -> tuple[dict[uuid.UUID, int], set[uuid.UUID], dict[uuid.UUID, int]]:
    return await StoryRepository(session).reactions([story.id for story in stories], viewer.id)


async def _visible(repository: StoryRepository, user: User, story_id: uuid.UUID) -> Story:
    story = await repository.visible(user.id, story_id)
    if story is None:
        raise NotFound("Історія вже зникла.")
    return story


def _groups(story_id: uuid.UUID) -> tuple[str, str, str]:
    """What notifications of a story are gathered by: its likes, its comments, the answers under it."""
    return f"story-like:{story_id}", f"story-comment:{story_id}", f"story-reply:{story_id}"


def _mentions(story_id: uuid.UUID) -> tuple[str, str]:
    """The same for people named on the story itself, and in the comments under it."""
    return f"story-mention:{story_id}", f"story-talk-mention:{story_id}"


def _words(story: Story) -> str:
    return "\n".join([*(item["text"] for item in story.texts), story.caption]).strip()


async def _tell_named(repository: StoryRepository, story: Story, actor: User, before: str = "") -> None:
    """People named with an @ on the story are told once, with a way right to it."""
    words = _words(story)
    named = await newly_named(repository.session, words, before)
    group, _ = _mentions(story.id)
    await _tell(repository, story, named, actor, NotificationKind.MENTION, group, words)


async def _tell(
    repository: StoryRepository,
    story: Story,
    people: set[uuid.UUID],
    actor: User,
    kind: NotificationKind,
    group: str,
    note: str = "",
    *,
    talk: bool = False,
) -> None:
    """`talk` opens the comments along with the story."""
    if story.community_id is not None:
        # Whoever has left a closed community hears no more of what is said in it.
        people = {person for person in people if await repository.visible(person, story.id)}
    link = f"/reader?story={story.id}{'&talk=1' if talk else ''}"
    await notify(repository.session, people, actor.id, kind, group=group, note=note, link=link)


async def like(session: AsyncSession, user: User, story_id: uuid.UUID, liked: bool) -> None:
    repository = StoryRepository(session)
    story = await _visible(repository, user, story_id)
    group, _, _ = _groups(story_id)
    if not liked:
        await repository.unlike(story_id, user.id)
        await take_back(session, user.id, [group])
    elif await repository.like(story_id, user.id):
        await _tell(repository, story, {story.user_id}, user, NotificationKind.STORY_LIKE, group)
    await session.commit()


async def comments(session: AsyncSession, user: User, story_id: uuid.UUID) -> list[tuple[StoryComment, bool]]:
    """Each comment with whether this person may delete it."""
    repository = StoryRepository(session)
    story = await _visible(repository, user, story_id)
    runs = await _manages(session, user, story)
    return [(item, runs or item.user_id == user.id) for item in await repository.comments(story_id)]


async def comment(session: AsyncSession, user: User, story_id: uuid.UUID, body: str) -> StoryComment:
    await discipline.ensure_may_write(session, user)
    # Comments are signed, so writing one needs a public profile.
    if not user.profile.is_public:
        raise Forbidden("Щоб коментувати, відкрий свій профіль для читачів.", "profile_required")
    repository = StoryRepository(session)
    story = await _visible(repository, user, story_id)
    item = StoryComment(story_id=story_id, user_id=user.id, body=body)
    repository.add_comment(item)
    _, comments, replies = _groups(story_id)
    # An answer opens with the person's address. One comment is told to each person once.
    named = mentioned_slugs(body)
    answered = await repository.talkers(story_id, named) if named else set()
    await _tell(repository, story, answered, user, NotificationKind.STORY_REPLY, replies, body, talk=True)
    maker = {story.user_id} - answered
    await _tell(repository, story, maker, user, NotificationKind.STORY_COMMENT, comments, body, talk=True)
    others = await newly_named(session, body) - answered - maker
    _, mentions = _mentions(story_id)
    await _tell(repository, story, others, user, NotificationKind.MENTION, mentions, body, talk=True)
    await session.commit()
    await session.refresh(item, ["created_at", "author"])
    return item


async def delete_comment(
    session: AsyncSession, user: User, story_id: uuid.UUID, comment_id: uuid.UUID
) -> None:
    """The writer removes their own words; whoever manages the story tidies it."""
    repository = StoryRepository(session)
    story = await _visible(repository, user, story_id)
    item = await repository.comment(story_id, comment_id)
    if item is None or (item.user_id != user.id and not await _manages(session, user, story)):
        raise NotFound("Коментар не знайдено.")
    await repository.remove_comment(item)
    groups = [*_groups(story_id)[1:], _mentions(story_id)[1]]
    await take_back(session, item.user_id, groups, item.body)
    await session.commit()
