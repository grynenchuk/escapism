"""The author of the week and the new voice, one row for each week."""

import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, func
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base


class WeekSpotlight(Base):
    """`week` is the Monday from which they are shown; they were chosen by the week before it."""

    __tablename__ = "week_spotlights"

    week: Mapped[date] = mapped_column(Date, primary_key=True)
    # Null when nobody was chosen, or their account is gone.
    author_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    voice_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
