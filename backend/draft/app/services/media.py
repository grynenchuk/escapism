"""Uploaded images. The upload is decoded to prove it is an image, stored privately, and only re-encoded
WebP copies are ever served, which also drops metadata such as GPS position."""

import io
import shutil
import uuid
import warnings
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Invalid, NotFound
from app.domain.enums import MediaStatus
from app.domain.permissions import Permission
from app.models import Media, User
from app.services import audit, jobs
from app.services.access import require

FORMATS = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
WIDTHS = (320, 640, 1280)
MAX_PIXELS = 40_000_000


def original_path(media_id: uuid.UUID) -> Path:
    return get_settings().media_root / "original" / str(media_id)


def public_dir(media_id: uuid.UUID) -> Path:
    return get_settings().media_root / "public" / str(media_id)


def inspect(data: bytes) -> tuple[str, int, int]:
    if len(data) > get_settings().max_upload_bytes:
        raise Invalid("Файл завеликий: дозволено до 8 МБ.", "file_too_large")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data), formats=list(FORMATS)) as image:
                width, height = image.size
                if width * height > MAX_PIXELS:
                    raise Invalid("Зображення завелике: зменш його розміри.", "file_too_large")
                image.load()
                return FORMATS[image.format or ""], width, height
    except Invalid:
        raise
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, Image.DecompressionBombError,
            Image.DecompressionBombWarning) as error:  # fmt: skip
        raise Invalid("Це не схоже на зображення JPEG, PNG або WebP.", "bad_image") from error


def store(db: Session, owner_id: uuid.UUID | None, data: bytes, filename: str) -> Media:
    """Adds the row and the original file. The caller commits."""
    mime, width, height = inspect(data)
    item = Media(
        id=uuid.uuid4(),
        owner_id=owner_id,
        filename=Path(filename).name[:200],
        mime=mime,
        size=len(data),
        width=width,
        height=height,
    )
    path = original_path(item.id)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    db.add(item)
    db.flush()
    jobs.enqueue(db, "process_image", {"media": str(item.id)}, str(item.id))
    return item


def upload(db: Session, user: User, data: bytes, filename: str) -> Media:
    item = store(db, user.id, data, filename)
    db.commit()
    return item


def process(db: Session, media_id: uuid.UUID) -> str:
    item = db.get(Media, media_id)
    if item is None:
        return "file was deleted"
    target = public_dir(item.id)
    target.mkdir(parents=True, exist_ok=True)
    with Image.open(original_path(item.id)) as source:
        image = ImageOps.exif_transpose(source)
        image = image.convert("RGBA" if "A" in image.getbands() or "transparency" in image.info else "RGB")
        widths = [w for w in WIDTHS if w < image.width] + [min(image.width, WIDTHS[-1])]
        for width in dict.fromkeys(widths):
            height = max(1, round(image.height * width / image.width))
            image.resize((width, height), Image.Resampling.LANCZOS).save(
                target / f"{width}.webp", "WEBP", quality=82, method=5
            )
    item.variants = list(dict.fromkeys(widths))
    item.status = MediaStatus.READY
    return f"{len(item.variants)} sizes"


def remove_files(media_id: uuid.UUID) -> None:
    original_path(media_id).unlink(missing_ok=True)
    shutil.rmtree(public_dir(media_id), ignore_errors=True)


def forget_files_of(db: Session, user_id: uuid.UUID) -> None:
    """File removal is a job: the rows may still be rolled back, the files could not be."""
    ids = [str(i) for i in db.scalars(select(Media.id).where(Media.owner_id == user_id))]
    if ids:
        jobs.enqueue(db, "delete_files", {"media": ids}, str(user_id))


def delete(db: Session, actor: User, media_id: uuid.UUID) -> None:
    require(actor, Permission.MEDIA_MANAGE)
    item = db.get(Media, media_id)
    if item is None:
        raise NotFound("Файл не знайдено.")
    audit.record(db, actor, "media.delete", "media", item.id, item.filename)
    jobs.enqueue(db, "delete_files", {"media": [str(item.id)]}, str(item.id))
    db.delete(item)
    db.commit()


def usable(db: Session, user: User, media_id: uuid.UUID | None) -> uuid.UUID | None:
    """A cover or photo must be the user's own upload, unless they manage the media library."""
    if media_id is None:
        return None
    item = db.get(Media, media_id)
    if item is None or (item.owner_id != user.id and not user.can(Permission.MEDIA_MANAGE)):
        raise Invalid("Зображення не знайдено. Завантаж його ще раз.", "bad_media")
    return item.id
