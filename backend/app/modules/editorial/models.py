"""What the editors add to a work whose author let them: notes beside the text, and a proposed version of it.

The author's own text never changes by itself: a proposal waits until the author takes or refuses it.
"""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of
from app.modules.users.models import Profile


class ProposalStatus(StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"


class EditorialNote(Base):
    __tablename__ = "editorial_notes"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"))
    editor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # The lines the note is about; empty when it is about the whole work.
    quote: Mapped[str] = mapped_column(String(500), default="", server_default="")
    body: Mapped[str] = mapped_column(String(1000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    editor: Mapped[Profile] = relationship(
        primaryjoin="foreign(EditorialNote.editor_id) == Profile.user_id", viewonly=True, lazy="joined"
    )

    __table_args__ = (
        Index("ix_editorial_notes_work_id", "work_id"),
        Index("ix_editorial_notes_editor_id", "editor_id"),
    )


class EditorialProposal(Base):
    __tablename__ = "editorial_proposals"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"))
    editor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(Text)
    # The text the editor started from: a proposal for a text since changed cannot be taken.
    base_body: Mapped[str] = mapped_column(Text)
    comment: Mapped[str] = mapped_column(String(1000), default="", server_default="")
    status: Mapped[str] = mapped_column(String(8), default=ProposalStatus.PENDING, server_default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    editor: Mapped[Profile] = relationship(
        primaryjoin="foreign(EditorialProposal.editor_id) == Profile.user_id", viewonly=True, lazy="joined"
    )

    __table_args__ = (
        CheckConstraint(one_of("status", ProposalStatus), name="status"),
        Index("ix_editorial_proposals_editor_id", "editor_id"),
        Index("ix_editorial_proposals_work_id", "work_id"),
        # One proposal waits for a work at a time.
        Index(
            "uq_editorial_proposals_pending",
            "work_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
    )
