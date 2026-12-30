"""Communities, who belongs to them, and their pictures."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, String, Text, false, func, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of
from app.modules.media.models import Media


class CommunityPrivacy(StrEnum):
    PUBLIC = "public"
    PRIVATE = "private"  # anyone sees the card and may ask to join
    HIDDEN = "hidden"  # not listed; joined by invitation only


class MemberRole(StrEnum):
    OWNER = "owner"
    ADMIN = "admin"
    MODERATOR = "moderator"
    MEMBER = "member"


class MemberStatus(StrEnum):
    ACTIVE = "active"
    PENDING = "pending"  # asked to join
    INVITED = "invited"
    BLOCKED = "blocked"


class CommunityImageKind(StrEnum):
    AVATAR = "avatar"
    COVER = "cover"


class Community(Base):
    __tablename__ = "communities"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    summary: Mapped[str] = mapped_column(String(240), default="", server_default="")
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    category: Mapped[str] = mapped_column(String(60), default="", server_default="")
    tags: Mapped[list[str]] = mapped_column(ARRAY(String(40)), default=list, server_default=text("'{}'"))
    rules: Mapped[str] = mapped_column(Text, default="", server_default="")
    language: Mapped[str] = mapped_column(String(12), default="uk", server_default="uk")
    privacy: Mapped[str] = mapped_column(String(10), default=CommunityPrivacy.PUBLIC, server_default="public")
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    images: Mapped[list["CommunityImage"]] = relationship(viewonly=True, lazy="selectin")

    __table_args__ = (
        CheckConstraint(one_of("privacy", CommunityPrivacy), name="privacy"),
        Index("ix_communities_created", text("created_at desc")),
    )


class CommunityMember(Base):
    __tablename__ = "community_members"

    community_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("communities.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(10), default=MemberRole.MEMBER, server_default="member")
    status: Mapped[str] = mapped_column(String(10), default=MemberStatus.ACTIVE, server_default="active")
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(one_of("role", MemberRole), name="role"),
        CheckConstraint(one_of("status", MemberStatus), name="status"),
        Index("ix_community_members_user_id", "user_id"),
    )


class CommunityImage(Base):
    """One avatar and one cover each. A new upload is a new row, so its address changes."""

    __tablename__ = "community_images"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    community_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("communities.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(10))
    media_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("media.id"), index=True)

    media: Mapped[Media] = relationship(viewonly=True, lazy="selectin")

    @property
    def content_type(self) -> str:
        return self.media.content_type

    __table_args__ = (
        CheckConstraint(one_of("kind", CommunityImageKind), name="kind"),
        Index("uq_community_images_kind", "community_id", "kind", unique=True),
    )


class CommunityTopic(Base):
    """One thread of a community's chat."""

    __tablename__ = "community_topics"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    community_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("communities.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(80))
    # Only the staff write here: a thread for news.
    staff_only: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CommunityMessage(Base):
    __tablename__ = "community_messages"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    topic_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("community_topics.id", ondelete="CASCADE"))
    sender_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reply_to_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("community_messages.id", ondelete="SET NULL"), index=True
    )
    pinned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        CheckConstraint("char_length(body) between 1 and 2000", name="body_length"),
        Index("ix_community_messages_topic_created", "topic_id", "created_at"),
        Index(
            "ix_community_messages_pinned",
            "topic_id",
            "pinned_at",
            postgresql_where=text("pinned_at is not null"),
        ),
    )


class CommunityMute(Base):
    """Someone asked to keep silent in the chat for a while. Apart from the membership, so that leaving and
    coming back does not lift it."""

    __tablename__ = "community_mutes"

    community_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("communities.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    until: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class CommunityMessageReaction(Base):
    __tablename__ = "community_message_reactions"

    message_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("community_messages.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(10))


class CommunityTopicRead(Base):
    """Until when a member has read a thread; what is newer and not their own is unread."""

    __tablename__ = "community_topic_reads"

    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("community_topics.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    read_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    __table_args__ = (Index("ix_community_topic_reads_user_id", "user_id"),)
