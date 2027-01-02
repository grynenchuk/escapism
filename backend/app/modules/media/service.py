"""Uploading, reading and throwing away pictures.

Who may read a picture is decided by the module that shows it: it registers a reader for its purpose.
A picture that nothing shows can be read only by whoever uploaded it.
"""

import asyncio
import uuid
from collections.abc import Awaitable, Callable, Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from app.core.errors import Conflict, Invalid, NotFound
from app.core.images import check_image, image_size, small_copy
from app.core.sounds import check_sound
from app.core.videos import check_video
from app.modules.jobs.service import enqueue
from app.modules.media.models import Media, MediaPurpose
from app.modules.media.repository import MediaRepository
from app.modules.media.schemas import MediaOut
from app.modules.media.storage import DatabaseStorage
from app.modules.users.models import User

CLEANUP_JOB = "media.cleanup"
# How long an upload may wait to be attached to something.
GRACE = timedelta(hours=24)
DAILY_UPLOADS = 60
DAILY_VIDEOS = 10
DAILY_MESSAGE_FILES = 100
CLEANUP_BATCH = 500
# A file never changes under its address, but who may see it can: a kept copy is shown at once and checked
# again behind the scenes. A story lives a day or two, so a copy of it is good for as long as it is shown.
KEEP = "private, max-age=300, stale-while-revalidate=86400"
KEEP_STORY = "private, max-age=86400"
# A person's picture is shown to everyone who sees their name, and a new one has a new address: the browser
# need not ask again. Still private: no one on the way may keep a picture its owner has taken down.
KEEP_FACE = "private, max-age=2592000, immutable"

# The longest side of the smaller copy of a picture: of a face wherever there is a name, and of a picture as
# wide as a page.
FACE = 320
WIDE = 1600
SIDES = {
    MediaPurpose.PROFILE_PHOTO: FACE,
    MediaPurpose.COMMUNITY_AVATAR: FACE,
    MediaPurpose.COMMUNITY_COVER: WIDE,
    MediaPurpose.EVENT_COVER: WIDE,
    MediaPurpose.POST: 1280,
}

Reader = Callable[[AsyncSession, User | None, uuid.UUID], Awaitable[bool]]
_readers: dict[str, Reader] = {}


def register_reader(purpose: MediaPurpose, reader: Reader) -> None:
    _readers[purpose] = reader


async def store(
    session: AsyncSession, owner: uuid.UUID, purpose: MediaPurpose, declared: str, data: bytes
) -> Media:
    """Checks and keeps a picture (a story may also keep a video, a message or a post a voice recording),
    in the caller's transaction."""
    video = purpose == MediaPurpose.STORY and declared.startswith("video/")
    sound = purpose in (MediaPurpose.MESSAGE, MediaPurpose.POST) and declared.startswith("audio/")
    check = check_video if video else check_sound if sound else check_image
    content_type = check(data, declared)
    media_id = uuid.uuid4()
    width, height = (None, None) if video or sound else image_size(data) or (None, None)
    media = Media(
        id=media_id,
        owner_id=owner,
        purpose=purpose,
        content_type=content_type,
        size=len(data),
        width=width,
        height=height,
        storage_key=str(media_id),
    )
    await MediaRepository(session).add(media)
    await DatabaseStorage(session).put(media.storage_key, data)
    if content_type.startswith("image/"):
        await _keep_small(session, media, await _make_small(media, data))
    return media


def _small_key(media: Media) -> str:
    return f"{media.storage_key}-small"


async def _make_small(media: Media, data: bytes) -> bytes | None:
    side = SIDES.get(MediaPurpose(media.purpose))
    return await asyncio.to_thread(small_copy, data, side) if side else None


async def _keep_small(session: AsyncSession, media: Media, small: bytes | None) -> None:
    media.thumb_key = _small_key(media) if small else media.storage_key
    if small:
        await DatabaseStorage(session).put(media.thumb_key, small)


async def small(session: AsyncSession, media: Media) -> tuple[bytes, str]:
    """The picture in the size pages show it in, and its type. Of one uploaded before there were smaller
    copies it is made at the first request."""
    if media.thumb_key and media.thumb_key != media.storage_key:
        data = await DatabaseStorage(session).get(media.thumb_key)
        if data is not None:
            return data, "image/webp"
    original, content_type = await content(session, media), media.content_type
    if media.thumb_key or not content_type.startswith("image/"):
        return original, content_type
    made = await _make_small(media, original)
    # Whoever comes at the same moment is answered as well, but only one keeps the copy.
    free = await MediaRepository(session).get_free(media.id)
    if free is not None and free.thumb_key is None:
        await _keep_small(session, free, made)
        await session.commit()
    return (made, "image/webp") if made else (original, content_type)


async def content(session: AsyncSession, media: Media) -> bytes:
    data = await DatabaseStorage(session).get(media.storage_key)
    if data is None:
        raise NotFound("Зображення не знайдено.")
    return data


async def discard(session: AsyncSession, rows: Sequence[Media]) -> None:
    """Deletes pictures that nothing points at any more, in the caller's transaction."""
    # The smaller copy may have been made since these rows were read.
    keys = [key for row in rows for key in (row.storage_key, _small_key(row))]
    await MediaRepository(session).remove([row.id for row in rows])
    await DatabaseStorage(session).delete(keys)


async def find(session: AsyncSession, ids: Sequence[uuid.UUID]) -> list[Media]:
    return await MediaRepository(session).many(ids)


async def require_own(
    session: AsyncSession, user: User, ids: Sequence[uuid.UUID], *, kind: str = "image/"
) -> None:
    """What a post or a work is given must be this person's own uploads of this kind."""
    found = await find(session, ids)
    ours = [
        m
        for m in found
        if m.owner_id == user.id and m.purpose == MediaPurpose.POST and m.content_type.startswith(kind)
    ]
    if len(set(ids)) != len(ids) or len(ours) != len(ids):
        message = "Додати можна лише власні завантажені файли."
        raise Invalid(message, "bad_media", {"media_ids": message})


async def upload(
    session: AsyncSession,
    user: User,
    declared: str,
    data: bytes,
    purpose: MediaPurpose = MediaPurpose.POST,
) -> MediaOut:
    """A file for a post, a story or a message, not yet shown anywhere."""
    repository = MediaRepository(session)
    now = datetime.now(UTC)
    messages = purpose == MediaPurpose.MESSAGE
    sent_today = await repository.uploads_since(user.id, now - timedelta(days=1), messages=messages)
    if messages and sent_today >= DAILY_MESSAGE_FILES:
        raise Conflict("Забагато файлів у повідомленнях за добу. Спробуй завтра.", "limit_reached")
    if not messages and sent_today >= DAILY_UPLOADS:
        raise Conflict("Забагато зображень за добу. Спробуй завтра.", "limit_reached")
    if (
        declared.startswith("video/")
        and await repository.uploads_since(user.id, now - timedelta(days=1), video=True) >= DAILY_VIDEOS
    ):
        raise Conflict("Забагато відео за добу. Спробуй завтра.", "limit_reached")
    media = await store(session, user.id, purpose, declared, data)
    # One clean-up a day is enough, and it comes after the grace period of this upload.
    await enqueue(session, CLEANUP_JOB, {}, f"{CLEANUP_JOB}:{now.date()}", GRACE + timedelta(hours=1))
    await session.commit()
    return MediaOut.of(media)


async def part(session: AsyncSession, media: Media, start: int, length: int) -> bytes:
    data = await DatabaseStorage(session).part(media.storage_key, start, length)
    if data is None:
        raise NotFound("Зображення не знайдено.")
    return data


async def readable(session: AsyncSession, viewer: User | None, media_id: uuid.UUID) -> Media:
    """The file's description, if this person may see it. The bytes are read apart, and only when needed."""
    media = await MediaRepository(session).get(media_id)
    if media is not None:
        own = viewer is not None and media.owner_id == viewer.id and media.purpose == MediaPurpose.POST
        reader = _readers.get(media.purpose)
        if own or (reader is not None and await reader(session, viewer, media.id)):
            return media
    raise NotFound("Зображення не знайдено.")


async def delete(session: AsyncSession, user: User, media_id: uuid.UUID) -> None:
    """Takes back an upload that is not shown anywhere."""
    media = await MediaRepository(session).get(media_id)
    loose = (MediaPurpose.POST, MediaPurpose.STORY)
    if media is None or media.owner_id != user.id or media.purpose not in loose:
        raise NotFound("Зображення не знайдено.")
    try:
        await discard(session, [media])
    except IntegrityError as error:
        raise Conflict("Цей файл уже опубліковано.", "in_use") from error
    await session.commit()


async def cleanup(session: AsyncSession, referenced: Sequence[InstrumentedAttribute[Any]]) -> str:
    """Removes old pictures that nothing points at. `referenced` must name every column that can.
    The caller commits."""
    before = datetime.now(UTC) - GRACE
    rows = await MediaRepository(session).orphans(before, referenced, CLEANUP_BATCH)
    await discard(session, rows)
    return f"removed: {len(rows)}"
