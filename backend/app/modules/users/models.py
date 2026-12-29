"""Tables of the users module. Only the database is described here; rules live in the service."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of
from app.modules.publications.publishing import PublishingRight


class UserStatus(StrEnum):
    ACTIVE = "active"
    SUSPENDED = "suspended"  # by the administration; cannot sign in
    DEACTIVATED = "deactivated"  # by the owner; signing in again reactivates


class Role(StrEnum):
    """What each role may do is decided in permissions.py."""

    READER = "reader"
    AUTHOR = "author"
    MODERATOR = "moderator"
    EDITOR = "editor"
    ADMINISTRATOR = "administrator"
    SUPER_ADMINISTRATOR = "super_administrator"


class LegalDocument(StrEnum):
    TERMS = "terms"
    PRIVACY = "privacy"


class User(Base):
    __tablename__ = "users"

    # Legacy accounts keep their UUID.
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(254))
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    password_hash: Mapped[str | None] = mapped_column(Text)
    # Links legacy accounts, which signed in only with Google.
    google_sub: Mapped[str | None] = mapped_column(String(255), unique=True)
    status: Mapped[str] = mapped_column(String(12), default=UserStatus.ACTIVE, server_default="active")
    status_reason: Mapped[str | None] = mapped_column(String(500))
    status_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # Loaded on purpose by the repository; touching them unloaded is an error, never a hidden query.
    profile: Mapped["Profile"] = relationship(
        back_populates="user", lazy="raise", cascade="all, delete-orphan", foreign_keys="Profile.user_id"
    )
    role_rows: Mapped[list["UserRole"]] = relationship(
        lazy="raise", cascade="all, delete-orphan", foreign_keys="UserRole.user_id"
    )

    __table_args__ = (
        Index("uq_users_email_lower", text("lower(email)"), unique=True),
        CheckConstraint(one_of("status", UserStatus), name="status"),
        Index("ix_users_created_at", "created_at"),
    )


class UserRole(Base):
    __tablename__ = "user_roles"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(30), primary_key=True)
    granted_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index("ix_user_roles_role", "role"),
        CheckConstraint(one_of("role", Role), name="role"),
    )


class Profile(Base):
    __tablename__ = "profiles"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    slug: Mapped[str] = mapped_column(String(90), unique=True)
    alias: Mapped[str] = mapped_column(String(60))
    # A few lines about the person, shown on their page.
    bio: Mapped[str] = mapped_column(String(600), default="", server_default="")
    # One link to the person's own page elsewhere (Telegram, Instagram and the like); empty if none.
    social_url: Mapped[str] = mapped_column(String(500), default="", server_default="")
    # A profile is private until its owner opens it. Works follow the profile's visibility.
    is_public: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    author_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    comments_restricted_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Who may publish without review: see app/modules/publications/publishing.py.
    publishing_right: Mapped[str | None] = mapped_column(String(20))
    publishing_right_granted_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    publishing_right_granted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    publishing_restricted: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    publishing_restriction_reason: Mapped[str | None] = mapped_column(String(500))
    # What the person wears: category to shop item slug. Changed only by the shop, which checks ownership.
    appearance: Mapped[dict[str, str]] = mapped_column(JSONB, default=dict, server_default=text("'{}'"))
    # Premium lasts until this moment; bought with Sparks, see app/modules/premium.
    premium_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The person's own picture. `appearance["photo"]` repeats it, so that it travels wherever a name does.
    photo_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"), index=True
    )
    # When the first walk through the site was finished or refused; until then it is offered.
    toured_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The author lets the editors leave notes on their works and propose versions of them.
    editorial_ok: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    # Premium only: the person is left out of the count of those on the site.
    hide_online: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    user: Mapped[User] = relationship(back_populates="profile", lazy="raise", foreign_keys=[user_id])

    __table_args__ = (
        CheckConstraint(
            f"publishing_right is null or {one_of('publishing_right', PublishingRight)}",
            name="publishing_right",
        ),
    )


class LegalConsent(Base):
    __tablename__ = "legal_consents"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    document: Mapped[str] = mapped_column(String(20), primary_key=True)  # terms, privacy
    version: Mapped[str] = mapped_column(String(20), primary_key=True)
    accepted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (CheckConstraint(one_of("document", LegalDocument), name="document"),)
