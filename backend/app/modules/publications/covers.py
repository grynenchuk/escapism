"""Cover pictures, kept as files on the server's disk.

Whatever is uploaded is decoded and written anew, so no file from a visitor is ever served as it came,
and what a camera records about the place and the device is left behind.
"""

import asyncio
import io
import logging
import re
import uuid
from collections.abc import Iterable
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Invalid, NotFound
from app.core.images import image_size
from app.modules.publications.models import Work
from app.modules.publications.repository import PublicationRepository
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

logger = logging.getLogger(__name__)

MAX_BYTES = 8 * 1024 * 1024
MAX_PIXELS = 40_000_000
SIZE = (1200, 1800)
NAME = re.compile(r"[0-9a-f]{32}\.webp")


def url(name: str | None) -> str | None:
    return f"/media/covers/{name}" if name else None


def path_of(media_dir: Path, name: str) -> Path:
    if not NAME.fullmatch(name):
        raise NotFound("Зображення не знайдено.")
    return media_dir / "covers" / name


@lru_cache(maxsize=4096)
def size_of(media_dir: Path, name: str | None) -> tuple[int, int] | None:
    """Width and height of a cover, so that a page can keep room for it. A name never gets another picture."""
    if not name:
        return None
    try:
        with path_of(media_dir, name).open("rb") as file:
            return image_size(file.read(32))
    except (OSError, NotFound):
        return None


def convert(data: bytes) -> bytes:
    """A JPEG, PNG or WebP as a WebP no larger than a cover needs."""
    try:
        with Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as source:
            # Read from the header, before the pixels take memory.
            if source.width * source.height > MAX_PIXELS:
                raise Invalid("Зображення завелике. Зменш його й спробуй знову.", "image_too_large")
            picture = ImageOps.exif_transpose(source)
            picture = picture.convert("RGBA" if picture.has_transparency_data else "RGB")
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        raise Invalid("Потрібне зображення JPEG, PNG або WebP.", "not_an_image") from None
    picture.thumbnail(SIZE)
    out = io.BytesIO()
    picture.save(out, "WEBP", quality=82, exif=b"", xmp=b"")
    return out.getvalue()


def _write(media_dir: Path, data: bytes) -> str:
    name = f"{uuid.uuid4().hex}.webp"
    target = path_of(media_dir, name)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return name


def discard(media_dir: Path, names: Iterable[str | None]) -> None:
    """Call after the commit: a file left over is harmless, a missing one is not."""
    for name in names:
        if not name:
            continue
        try:
            path_of(media_dir, name).unlink(missing_ok=True)
        except OSError:
            logger.warning("cover not removed", exc_info=True, extra={"data": {"name": name}})


async def _own(session: AsyncSession, user: User, work_id: uuid.UUID) -> Work:
    require(permissions_of(user), Permission.WORK_CREATE)
    work = await PublicationRepository(session).draft_for(work_id, user.id)
    if work is None:
        raise NotFound("Твір не знайдено.")
    return work


async def put(session: AsyncSession, user: User, work_id: uuid.UUID, data: bytes, media_dir: Path) -> Work:
    converted = await asyncio.to_thread(convert, data)
    work = await _own(session, user, work_id)
    old = work.cover
    work.cover = await asyncio.to_thread(_write, media_dir, converted)
    await session.commit()
    await session.refresh(work)
    discard(media_dir, [old])
    return work


async def remove(session: AsyncSession, user: User, work_id: uuid.UUID, media_dir: Path) -> Work:
    work = await _own(session, user, work_id)
    old = work.cover
    work.cover = None
    await session.commit()
    await session.refresh(work)
    discard(media_dir, [old])
    return work


async def of_author(session: AsyncSession, author_id: uuid.UUID) -> list[str]:
    """Every cover of an author's works, to remove the files along with the account."""
    return [work.cover for work in await PublicationRepository(session).managed_for(author_id) if work.cover]
