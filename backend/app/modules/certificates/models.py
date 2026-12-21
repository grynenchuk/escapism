"""Certificates: documents with a number anyone can check, and the wording they are made from."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base, one_of


class TemplateKind(StrEnum):
    WINNER = "winner"
    PLACE = "place"
    FINALIST = "finalist"
    PARTICIPANT = "participant"
    JURY = "jury"
    HONOUR = "honour"
    ACHIEVEMENT = "achievement"


class CertificateStatus(StrEnum):
    ISSUED = "issued"
    SUPERSEDED = "superseded"  # reissued under a new number
    REVOKED = "revoked"


class CertificateTemplate(Base):
    __tablename__ = "certificate_templates"

    kind: Mapped[str] = mapped_column(String(20), primary_key=True)
    heading: Mapped[str] = mapped_column(String(60))
    line: Mapped[str] = mapped_column(String(200))
    signer_name: Mapped[str] = mapped_column(String(120), default="", server_default="")
    signer_title: Mapped[str] = mapped_column(String(120), default="", server_default="")
    accent: Mapped[str] = mapped_column(String(7), default="#70434c", server_default="#70434c")

    __table_args__ = (CheckConstraint(one_of("kind", TemplateKind), name="kind"),)


class Certificate(Base):
    """`data` is everything printed, copied at the time of issue: later edits do not change a document."""

    __tablename__ = "certificates"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    number: Mapped[str] = mapped_column(String(30), unique=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    template: Mapped[str] = mapped_column(String(20))
    # What it certifies: "award:<id>" or "achievement:<user>:<id>".
    source: Mapped[str] = mapped_column(String(100))
    data: Mapped[dict[str, str]] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(10), default=CertificateStatus.ISSUED, server_default="issued")
    revoke_reason: Mapped[str | None] = mapped_column(String(500))
    replaced_by: Mapped[str | None] = mapped_column(String(30))
    issued_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(one_of("status", CertificateStatus), name="status"),
        Index("uq_certificates_source", "source", unique=True, postgresql_where=text("status = 'issued'")),
    )
