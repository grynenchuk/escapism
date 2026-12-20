"""Community stories that point to a published work."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base
from app.modules.publications.models import Work
from app.modules.users.models import Profile


class Story(Base):
    __tablename__ = "stories"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    work_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"))
    caption: Mapped[str] = mapped_column(String(240), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    author: Mapped[Profile] = relationship(
        primaryjoin="foreign(Story.user_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    work: Mapped[Work] = relationship(lazy="joined")

    __table_args__ = (
        Index("ix_stories_expires_created", "expires_at", "created_at"),
        Index("ix_stories_user_created", "user_id", "created_at"),
    )


class StoryLike(Base):
    __tablename__ = "story_likes"

    story_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("stories.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)

    __table_args__ = (Index("ix_story_likes_user_id", "user_id"),)


class StoryComment(Base):
    __tablename__ = "story_comments"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    story_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("stories.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    author: Mapped[Profile] = relationship(
        primaryjoin="foreign(StoryComment.user_id) == Profile.user_id", viewonly=True, lazy="joined"
    )

    __table_args__ = (
        Index("ix_story_comments_story_created", "story_id", "created_at"),
        Index("ix_story_comments_user_id", "user_id"),
    )
