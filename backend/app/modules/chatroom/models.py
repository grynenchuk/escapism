"""The common chat: one room for everyone, split into a few themed channels."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base, one_of


class Channel(StrEnum):
    GENERAL = "general"
    READING = "reading"
    WRITING = "writing"
    OFFTOP = "offtop"


class ChatroomMessage(Base):
    __tablename__ = "chatroom_messages"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    channel: Mapped[str] = mapped_column(String(10))
    sender_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    body: Mapped[str] = mapped_column(String(2000))
    reply_to_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("chatroom_messages.id", ondelete="SET NULL"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    pinned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        CheckConstraint(one_of("channel", Channel), name="channel"),
        Index("ix_chatroom_messages_channel_created", "channel", "created_at"),
        Index(
            "ix_chatroom_messages_pinned",
            "channel",
            "pinned_at",
            postgresql_where=text("pinned_at is not null"),
        ),
    )


class ChatroomReaction(Base):
    """One per person and message."""

    __tablename__ = "chatroom_reactions"

    message_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("chatroom_messages.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    kind: Mapped[str] = mapped_column(String(12))


class ChatroomRead(Base):
    """Until when a person has read a channel, the same on all their devices."""

    __tablename__ = "chatroom_reads"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    channel: Mapped[str] = mapped_column(String(10), primary_key=True)
    read_until: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    __table_args__ = (CheckConstraint(one_of("channel", Channel), name="channel"),)
