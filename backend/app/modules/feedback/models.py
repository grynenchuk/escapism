"""What people send to the administration (complaints and suggestions) and what it tells them about
supporting the site."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, SmallInteger, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of
from app.modules.users.models import Profile


class ComplaintTarget(StrEnum):
    POST = "post"  # a post or a comment
    WORK = "work"
    PROFILE = "profile"
    GENERAL = "general"  # not about one thing: the separate form


class ComplaintReason(StrEnum):
    SPAM = "spam"
    ABUSE = "abuse"
    HATE = "hate"
    PLAGIARISM = "plagiarism"
    ADULT = "adult"
    ILLEGAL = "illegal"
    OTHER = "other"


class ComplaintStatus(StrEnum):
    NEW = "new"
    REVIEWING = "reviewing"
    RESOLVED = "resolved"  # something was done
    REJECTED = "rejected"  # nothing wrong was found


OPEN_COMPLAINT = (ComplaintStatus.NEW, ComplaintStatus.REVIEWING)


class SuggestionCategory(StrEnum):
    FEATURE = "feature"
    CONTENT = "content"
    PROBLEM = "problem"
    EVENT = "event"
    OTHER = "other"


class SuggestionStatus(StrEnum):
    NEW = "new"
    REVIEWING = "reviewing"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    DONE = "done"


class Complaint(Base):
    __tablename__ = "complaints"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    reporter_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    target_type: Mapped[str] = mapped_column(String(10))
    # No foreign key: the complaint outlives what it is about.
    target_id: Mapped[uuid.UUID | None]
    # Whose it is, so that nobody who may decide learns who complained about them.
    target_owner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    # The name, the words and the address as they were when the complaint was made.
    target_label: Mapped[str] = mapped_column(String(200))
    excerpt: Mapped[str] = mapped_column(String(500), default="", server_default="")
    link: Mapped[str] = mapped_column(String(200), default="", server_default="")
    reason: Mapped[str] = mapped_column(String(20))
    details: Mapped[str] = mapped_column(String(2000), default="", server_default="")
    status: Mapped[str] = mapped_column(String(10), default=ComplaintStatus.NEW, server_default="new")
    answer: Mapped[str] = mapped_column(String(500), default="", server_default="")
    decided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    reporter: Mapped[Profile] = relationship(
        primaryjoin="foreign(Complaint.reporter_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    decider: Mapped[Profile | None] = relationship(
        primaryjoin="foreign(Complaint.decided_by) == Profile.user_id", viewonly=True, lazy="joined"
    )

    __table_args__ = (
        CheckConstraint(one_of("target_type", ComplaintTarget), name="target_type"),
        CheckConstraint(one_of("reason", ComplaintReason), name="reason"),
        CheckConstraint(one_of("status", ComplaintStatus), name="status"),
        # One open complaint of a person about one thing.
        Index(
            "uq_complaints_open",
            "reporter_id",
            "target_type",
            "target_id",
            unique=True,
            postgresql_where=text("status in ('new', 'reviewing') and target_id is not null"),
        ),
        Index("ix_complaints_status_created", "status", "created_at"),
        Index("ix_complaints_reporter_id", "reporter_id"),
        Index("ix_complaints_target", "target_type", "target_id"),
    )


class Suggestion(Base):
    __tablename__ = "suggestions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    category: Mapped[str | None] = mapped_column(String(10))
    topic: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(String(3000))
    status: Mapped[str] = mapped_column(String(10), default=SuggestionStatus.NEW, server_default="new")
    reply: Mapped[str] = mapped_column(String(500), default="", server_default="")
    replied_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    author: Mapped[Profile] = relationship(
        primaryjoin="foreign(Suggestion.author_id) == Profile.user_id", viewonly=True, lazy="joined"
    )

    __table_args__ = (
        CheckConstraint(one_of("category", SuggestionCategory), name="category"),
        CheckConstraint(one_of("status", SuggestionStatus), name="status"),
        Index("ix_suggestions_status_created", "status", "created_at"),
        Index("ix_suggestions_author_id", "author_id"),
    )


class SupportPage(Base):
    """One row, made the first time the page is saved."""

    __tablename__ = "support_page"

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(String(5000), default="", server_default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (CheckConstraint("id = 1", name="single"),)


class SupportMethod(Base):
    __tablename__ = "support_methods"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    position: Mapped[int]
    name: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(String(1000), default="", server_default="")
    url: Mapped[str] = mapped_column(String(500), default="", server_default="")
    # Card or account numbers and the like: shown as text to copy. No payment happens on the site.
    details: Mapped[str] = mapped_column(String(1000), default="", server_default="")
    hidden: Mapped[bool] = mapped_column(default=False, server_default=text("false"))


class SocialLinks(Base):
    """One row, made the first time the links are saved."""

    __tablename__ = "social_links"

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    tiktok: Mapped[str] = mapped_column(String(500), default="", server_default="")
    threads: Mapped[str] = mapped_column(String(500), default="", server_default="")
    instagram: Mapped[str] = mapped_column(String(500), default="", server_default="")
    telegram: Mapped[str] = mapped_column(String(500), default="", server_default="")
    facebook: Mapped[str] = mapped_column(String(500), default="", server_default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (CheckConstraint("id = 1", name="single"),)
