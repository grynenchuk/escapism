"""API shapes for story sharing."""

import uuid
from datetime import datetime

from pydantic import Field

from app.api.schemas import In
from app.modules.publications.schemas import AuthorOut, WorkCard
from app.modules.stories.models import Story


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

    @classmethod
    def of(cls, story: Story, mine: bool) -> "StoryOut":
        return cls(
            id=story.id,
            caption=story.caption,
            created_at=story.created_at,
            expires_at=story.expires_at,
            author=AuthorOut(alias=story.author.alias, slug=story.author.slug),
            work=WorkCard.of(story.work),
            mine=mine,
        )
