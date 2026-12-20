"""API shapes for contests."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.api.schemas import In
from app.modules.publications.schemas import AuthorOut, WorkCard

Stage = Literal["accepting", "judging", "completed"]


class ContestCreate(In):
    title: str = Field(min_length=2, max_length=120)
    conditions: str = Field(min_length=1, max_length=6000)
    topic: str = Field(default="", max_length=250)
    prize: int = Field(default=0, ge=0, le=100_000)
    closes_at: datetime


class EntryCreate(In):
    work_slug: str = Field(min_length=1, max_length=110)


class ResultsIn(In):
    # Entry ids in order: first place, then second, then third.
    places: list[uuid.UUID] = Field(min_length=1, max_length=3)


class ScoreIn(In):
    score: int = Field(ge=1, le=10)


class VoteIn(In):
    entry_id: uuid.UUID


class EntryOut(In):
    id: uuid.UUID
    author: AuthorOut
    work: WorkCard
    place: int | None
    mine: bool
    # The judges' average and the readers' votes: hidden until the results, except from the organisers.
    score: float | None
    votes: int | None
    my_score: int | None
    my_vote: bool


class ContestOut(In):
    id: uuid.UUID
    title: str
    conditions: str
    topic: str
    prize: int
    closes_at: datetime
    stage: Stage
    entries: list[EntryOut]
    can_manage: bool
    judges: list[AuthorOut]
    is_judge: bool
