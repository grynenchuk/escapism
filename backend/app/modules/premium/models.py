"""Paid promotion of one's own posts and works. Premium itself is a date on the profile."""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base


class Promotion(Base):
    """One paid (or Premium's free) spell of being shown to others. It runs from the moment it is made."""

    __tablename__ = "promotions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    post_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"))
    work_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"))
    hours: Mapped[int] = mapped_column(Integer)
    # What was paid; zero for the free one that comes with Premium.
    price: Mapped[int] = mapped_column(Integer)
    # Times it was shown to someone other than its owner.
    views: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Sent by the browser and kept across retries, so a repeated request charges once.
    request_id: Mapped[uuid.UUID] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        UniqueConstraint("user_id", "request_id", name="uq_promotions_user_id"),
        CheckConstraint("num_nonnulls(post_id, work_id) = 1", name="one_target"),
        CheckConstraint("price >= 0", name="price_not_negative"),
        Index("ix_promotions_ends", "ends_at"),
        Index("ix_promotions_user_newest", "user_id", "created_at"),
        Index("ix_promotions_post_id", "post_id"),
        Index("ix_promotions_work_id", "work_id"),
    )
