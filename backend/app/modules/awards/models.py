"""Awards: recognition an author received, from a contest or from the administration."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base, one_of


class AwardKind(StrEnum):
    PLACE = "place"
    FINALIST = "finalist"
    PARTICIPANT = "participant"
    JURY = "jury"  # a special distinction
    AUDIENCE = "audience"
    DEBUT = "debut"
    DISCOVERY = "discovery"
    CONTRIBUTION = "contribution"
    LAUREATE = "laureate"


class AwardStatus(StrEnum):
    CONFIRMED = "confirmed"
    REVOKED = "revoked"


class Award(Base):
    """Names are copied, so the award outlives the contest. Never deleted: revoked."""

    __tablename__ = "awards"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20))
    title: Mapped[str] = mapped_column(String(180))
    description: Mapped[str] = mapped_column(String(1000), default="", server_default="")
    contest_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("contests.id", ondelete="SET NULL"), index=True
    )
    contest_title: Mapped[str] = mapped_column(String(180), default="", server_default="")
    entry_title: Mapped[str] = mapped_column(String(180), default="", server_default="")
    nomination: Mapped[str] = mapped_column(String(120), default="", server_default="")
    place: Mapped[int | None] = mapped_column(Integer)
    points: Mapped[int | None] = mapped_column(Integer)
    # Who gave it: the curator of a contest, or «Escapism».
    issuer: Mapped[str] = mapped_column(String(180))
    note: Mapped[str] = mapped_column(String(1000), default="", server_default="")
    # Whether it counts towards statistics: a contest with too few authors does not.
    counts: Mapped[bool] = mapped_column(default=True, server_default=text("true"))
    status: Mapped[str] = mapped_column(String(10), default=AwardStatus.CONFIRMED, server_default="confirmed")
    # The same decision said twice is one award.
    dedupe_key: Mapped[str] = mapped_column(String(300))
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoke_reason: Mapped[str | None] = mapped_column(String(500))

    __table_args__ = (
        CheckConstraint(one_of("kind", AwardKind), name="kind"),
        CheckConstraint(one_of("status", AwardStatus), name="status"),
        CheckConstraint("(kind = 'place') = (place is not null)", name="place_of_kind"),
        CheckConstraint("place between 1 and 100", name="place"),
        Index("uq_awards_active", "dedupe_key", unique=True, postgresql_where=text("status = 'confirmed'")),
    )
