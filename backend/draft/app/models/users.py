import uuid

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.domain.enums import UserStatus
from app.domain.permissions import Permission, permissions_for, rank
from app.models.base import Base, CreatedAt, Moment, Pk, Str, Timestamped


class User(Timestamped, Base):
    __tablename__ = "users"

    id: Mapped[Pk]
    email: Mapped[Str]
    email_verified_at: Mapped[Moment | None]
    password_hash: Mapped[Str | None]
    google_sub: Mapped[Str | None] = mapped_column(unique=True)
    status: Mapped[str] = mapped_column(String(20), default=UserStatus.ACTIVE, server_default="active")
    suspended_reason: Mapped[Str | None]
    last_seen_at: Mapped[Moment | None]
    email_notifications: Mapped[bool] = mapped_column(default=True, server_default=text("true"))

    profile: Mapped["Profile"] = relationship(
        back_populates="user", cascade="all, delete-orphan", lazy="joined"
    )
    role_rows: Mapped[list["UserRole"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", foreign_keys="UserRole.user_id"
    )

    __table_args__ = (
        Index("uq_users_email_lower", text("lower(email)"), unique=True),
        CheckConstraint("status in ('active','suspended')", name="status"),
    )

    @property
    def roles(self) -> list[str]:
        return sorted(r.role for r in self.role_rows)

    @property
    def permissions(self) -> frozenset[Permission]:
        return permissions_for(self.roles)

    @property
    def rank(self) -> int:
        return rank(self.roles)

    def can(self, permission: Permission) -> bool:
        return permission in self.permissions


class UserRole(Base):
    __tablename__ = "user_roles"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(30), primary_key=True)
    granted_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[CreatedAt]


class Profile(Timestamped, Base):
    __tablename__ = "profiles"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    slug: Mapped[str] = mapped_column(String(90), unique=True)
    alias: Mapped[str] = mapped_column(String(60))
    name: Mapped[str] = mapped_column(String(70), default="", server_default="")
    story: Mapped[Str] = mapped_column(default="", server_default="")
    city: Mapped[str] = mapped_column(String(100), default="", server_default="")
    social: Mapped[str] = mapped_column(String(500), default="", server_default="")
    directions: Mapped[list[str]] = mapped_column(ARRAY(String(30)), default=list, server_default="{}")
    photo_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id", ondelete="SET NULL"))
    # A profile is private until its owner opens it. Works follow the profile's visibility.
    is_public: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    reader_settings: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")

    user: Mapped[User] = relationship(back_populates="profile")
    photo: Mapped["Media | None"] = relationship(lazy="joined", foreign_keys=[photo_id])  # noqa: F821

    __table_args__ = (
        Index(
            "ix_profiles_alias_trgm",
            "alias",
            postgresql_using="gin",
            postgresql_ops={"alias": "gin_trgm_ops"},
        ),
    )


class UserSession(Base):
    __tablename__ = "sessions"

    id: Mapped[Pk]
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    user_agent: Mapped[str] = mapped_column(String(300), default="", server_default="")
    created_at: Mapped[CreatedAt]
    last_seen_at: Mapped[CreatedAt]
    expires_at: Mapped[Moment]

    user: Mapped[User] = relationship(lazy="joined")


class UserToken(Base):
    """One-time links sent by email."""

    __tablename__ = "user_tokens"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    purpose: Mapped[str] = mapped_column(String(20))  # verify_email, reset_password
    expires_at: Mapped[Moment]


class LegalConsent(Base):
    __tablename__ = "legal_consents"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    document: Mapped[str] = mapped_column(String(20), primary_key=True)
    version: Mapped[str] = mapped_column(String(20), primary_key=True)
    accepted_at: Mapped[CreatedAt]
