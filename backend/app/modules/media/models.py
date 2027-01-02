"""Every uploaded picture. Other tables point at `media.id`; the bytes are kept by the storage."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, LargeBinary, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base, one_of


class MediaPurpose(StrEnum):
    """What the file is for. It decides who may read it."""

    POST = "post"  # pictures and recordings of a voice
    EVENT_COVER = "event_cover"
    EVENT_GALLERY = "event_gallery"
    COMMUNITY_AVATAR = "community_avatar"
    COMMUNITY_COVER = "community_cover"
    STORY = "story"  # pictures and short videos
    PROFILE_PHOTO = "profile_photo"
    MESSAGE = "message"  # pictures and voice messages of private conversations


class Media(Base):
    __tablename__ = "media"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    purpose: Mapped[str] = mapped_column(String(20))
    content_type: Mapped[str] = mapped_column(String(20))
    size: Mapped[int] = mapped_column(Integer)
    # Null when the header of the file does not say.
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    storage_key: Mapped[str] = mapped_column(String(64))
    # The smaller copy; the same as `storage_key` when the picture itself is small enough. Null until made.
    thumb_key: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(one_of("purpose", MediaPurpose), name="purpose"),
        CheckConstraint(
            "content_type in ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', "
            "'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg')",
            name="content_type",
        ),
        Index("ix_media_owner_created", "owner_id", "created_at"),
    )


class MediaBlob(Base):
    """The bytes, while the database is the storage. Only `storage.py` reads this table."""

    __tablename__ = "media_blobs"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    data: Mapped[bytes] = mapped_column(LargeBinary)
