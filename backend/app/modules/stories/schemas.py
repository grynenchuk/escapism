"""API shapes for story sharing."""

import uuid
from datetime import datetime

from pydantic import Field

from app.api.schemas import In
from app.modules.publications.schemas import AuthorOut, WorkCard
from app.modules.stories.models import Story, StoryComment


class StoryCreate(In):
    work_slug: str = Field(min_length=1, max_length=110)
    caption: str = Field(default="", max_length=240)


class StoryOut(In):
    id: uuid.UUID
    caption: str
    created_at: datetime
    expires_at: datetime
    author: AuthorOut
    work: WorkCard
    mine: bool
    likes: int
    liked: bool
    comments: int

    @classmethod
    def of(
        cls, story: Story, mine: bool, likes: int = 0, liked: bool = False, comments: int = 0
    ) -> "StoryOut":
        return cls(
            id=story.id,
            caption=story.caption,
            created_at=story.created_at,
            expires_at=story.expires_at,
            author=AuthorOut.of(story.author),
            work=WorkCard.of(story.work),
            mine=mine,
            likes=likes,
            liked=liked,
            comments=comments,
        )


class StoryCommentCreate(In):
    body: str = Field(min_length=1, max_length=500)


class StoryCommentOut(In):
    id: uuid.UUID
    body: str
    created_at: datetime
    author: AuthorOut
    can_delete: bool

    @classmethod
    def of(cls, comment: StoryComment, can_delete: bool) -> "StoryCommentOut":
        return cls(
            id=comment.id,
            body=comment.body,
            created_at=comment.created_at,
            author=AuthorOut.of(comment.author),
            can_delete=can_delete,
        )
