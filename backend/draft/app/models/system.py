import uuid

from sqlalchemy import BigInteger, ForeignKey, Identity, Index, String, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.domain.enums import JobStatus, MediaStatus
from app.models.base import Base, CreatedAt, Moment, Pk, Str, Timestamped


class Media(Base):
    __tablename__ = "media"
    id: Mapped[Pk]
    owner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(200), default="", server_default="")
    mime: Mapped[str] = mapped_column(String(40))
    size: Mapped[int]
    width: Mapped[int]
    height: Mapped[int]
    status: Mapped[str] = mapped_column(String(10), default=MediaStatus.PENDING, server_default="pending")
    # Widths of the generated WebP files. The uploaded original is never served.
    variants: Mapped[list[int]] = mapped_column(JSONB, default=list, server_default="[]")
    created_at: Mapped[CreatedAt]


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[Pk]
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[Str] = mapped_column(default="", server_default="")
    link: Mapped[str] = mapped_column(String(300), default="", server_default="")
    dedupe_key: Mapped[str] = mapped_column(String(200))
    read_at: Mapped[Moment | None]
    created_at: Mapped[CreatedAt]
    __table_args__ = (
        Index("uq_notifications_dedupe", "user_id", "dedupe_key", unique=True),
        Index("ix_notifications_inbox", "user_id", text("created_at desc")),
    )


class Announcement(Base):
    __tablename__ = "announcements"
    id: Mapped[Pk]
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[Str] = mapped_column(default="", server_default="")
    link: Mapped[str] = mapped_column(String(300), default="", server_default="")
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[CreatedAt]
    recipients: Mapped[int | None]  # set when delivery has finished


class Job(Base):
    """Background work, written in the same transaction as the change that needs it."""

    __tablename__ = "jobs"
    id: Mapped[Pk]
    kind: Mapped[str] = mapped_column(String(40))
    payload: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    dedupe_key: Mapped[str] = mapped_column(String(200), unique=True)
    status: Mapped[str] = mapped_column(String(10), default=JobStatus.PENDING, server_default="pending")
    attempts: Mapped[int] = mapped_column(default=0, server_default="0")
    last_error: Mapped[Str | None]
    result: Mapped[Str | None]
    run_after: Mapped[CreatedAt]
    started_at: Mapped[Moment | None]
    finished_at: Mapped[Moment | None]
    created_at: Mapped[CreatedAt]
    __table_args__ = (
        Index("ix_jobs_due", "run_after", postgresql_where=text("status in ('pending','running')")),
        Index("ix_jobs_status", "status", text("created_at desc")),
    )


class AuditEntry(Base):
    """Administrative actions. Rows outlive the accounts they mention: names are copied, not referenced."""

    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(index=True)
    actor_label: Mapped[str] = mapped_column(String(120))
    action: Mapped[str] = mapped_column(String(60), index=True)
    target_type: Mapped[str] = mapped_column(String(30))
    target_id: Mapped[str] = mapped_column(String(60))
    target_label: Mapped[str] = mapped_column(String(200), default="", server_default="")
    details: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    created_at: Mapped[CreatedAt] = mapped_column(index=True)


class SiteSettings(Timestamped, Base):
    __tablename__ = "site_settings"
    id: Mapped[int] = mapped_column(primary_key=True, default=1)
    values: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
