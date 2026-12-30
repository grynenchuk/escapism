"""Stories: a person's own, or a community's. Each lasts a day."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base
from app.modules.media.models import Media
from app.modules.publications.models import Work
from app.modules.users.models import Profile


class Story(Base):
    __tablename__ = "stories"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    # Who made it. A community story belongs to the community: its staff manage it.
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    community_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("communities.id", ondelete="CASCADE"))
    work_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"))
    # A post or a comment shown as a card.
    post_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"))
    media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"))
    caption: Mapped[str] = mapped_column(String(240), default="", server_default="")
    # Text placed over the story: see StoryText.
    texts: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, server_default=text("'[]'"))
    background: Mapped[str] = mapped_column(String(10), default="plum", server_default="plum")
    # Where the card of the work or the post was put: see StoryPlace. Null: in the middle.
    card: Mapped[dict[str, float] | None] = mapped_column(JSONB(none_as_null=True))
    frame: Mapped[str] = mapped_column(String(10), default="", server_default="")
    # A link the viewer may open: see StoryLink.
    link: Mapped[dict[str, str] | None] = mapped_column(JSONB(none_as_null=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    author: Mapped[Profile] = relationship(
        primaryjoin="foreign(Story.user_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    work: Mapped[Work | None] = relationship(lazy="joined")
    media: Mapped[Media | None] = relationship(lazy="joined")

    __table_args__ = (
        CheckConstraint(
            "work_id is not null or media_id is not null or jsonb_array_length(texts) > 0 "
            "or post_id is not null",
            name="content",
        ),
        Index("ix_stories_expires_created", "expires_at", "created_at"),
        Index("ix_stories_user_created", "user_id", "created_at"),
        Index("ix_stories_community_id", "community_id"),
        Index("ix_stories_post_id", "post_id"),
        Index("uq_stories_media_id", "media_id", unique=True),
    )


class StoryView(Base):
    __tablename__ = "story_views"

    story_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("stories.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    # Unknown for views made before the time was kept.
    viewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (Index("ix_story_views_user_id", "user_id"),)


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
