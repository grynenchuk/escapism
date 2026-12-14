"""Tables of the social module. Rules live in the service."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of
from app.modules.publications.models import Work
from app.modules.users.models import Profile


class Post(Base):
    """A short post. A reply is a post with a parent; `root_id` is the top of its thread."""

    __tablename__ = "posts"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    parent_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"))
    root_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"))
    # A post may point to a published work, shown as an attachment.
    work_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("works.id", ondelete="SET NULL"))
    body: Mapped[str] = mapped_column(Text)
    # The lines of the work this comment is about, copied when it was written.
    quote: Mapped[str | None] = mapped_column(String(500))
    # A discussion that is about a literary subject rather than one work.
    topic: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    author: Mapped[Profile] = relationship(
        primaryjoin="foreign(Post.user_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    work: Mapped[Work | None] = relationship(lazy="joined")

    __table_args__ = (
        CheckConstraint("char_length(body) between 1 and 1000", name="body_length"),
        Index("ix_posts_created", "created_at"),
        Index("ix_posts_user_created", "user_id", "created_at"),
        Index("ix_posts_parent_created", "parent_id", "created_at"),
        Index("ix_posts_work_created", "work_id", "created_at"),
    )


class PostLike(Base):
    __tablename__ = "post_likes"

    post_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (Index("ix_post_likes_user", "user_id"),)


class NotificationKind(StrEnum):
    LIKE = "like"
    REPLY = "reply"
    FOLLOW = "follow"


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    actor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(12))
    post_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    actor: Mapped[Profile] = relationship(
        primaryjoin="foreign(Notification.actor_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    post: Mapped[Post | None] = relationship(lazy="joined")

    __table_args__ = (
        CheckConstraint(one_of("kind", NotificationKind), name="kind"),
        CheckConstraint("user_id <> actor_id", name="not_self"),
        Index("ix_notifications_user_created", "user_id", "created_at"),
    )


class Conversation(Base):
    """A private conversation between two people."""

    __tablename__ = "conversations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ConversationMember(Base):
    __tablename__ = "conversation_members"

    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    last_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (Index("ix_conversation_members_user", "user_id"),)


class Message(Base):
    __tablename__ = "messages"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"))
    sender_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint("char_length(body) between 1 and 2000", name="body_length"),
        Index("ix_messages_conversation_created", "conversation_id", "created_at"),
    )
