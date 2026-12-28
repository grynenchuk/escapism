"""API shapes of what the home page puts forward."""

import uuid
from datetime import date, datetime

from pydantic import BaseModel, Field

from app.api.schemas import In
from app.modules.publications.schemas import WorkCard
from app.modules.showcase.models import MarkKind, PickKind, PickSource, ShowcaseMark, ShowcasePick


class RecognisedWork(BaseModel):
    work: WorkCard
    likes: int
    # «Вибір редакції».
    chosen: bool


class WinnerOut(BaseModel):
    # The day, or the Monday of the week.
    starts: date
    work: WorkCard


class ShowcaseOut(BaseModel):
    # Null while nothing had enough votes.
    day: WorkCard | None
    week: WorkCard | None
    recognised: list[RecognisedWork]
    # The works readers have responded to most, for all time, the best first.
    top: list[RecognisedWork]


class Votes(BaseModel):
    """People, not acts: two comments of one person are one."""

    people: int
    likes: int
    comments: int
    saves: int
    reposts: int
    score: float


class PickOut(Votes):
    kind: PickKind
    starts: date
    # Null when nobody won, or when the work was deleted since.
    work_id: uuid.UUID | None
    title: str
    author: str
    source: PickSource
    reason: str
    # Whether readers can see the work now.
    visible: bool

    @classmethod
    def of(cls, row: ShowcasePick, visible: set[uuid.UUID]) -> "PickOut":
        return cls(
            kind=PickKind(row.kind),
            starts=row.starts,
            work_id=row.work_id,
            title=row.work_title,
            author=row.author,
            source=PickSource(row.source),
            reason=row.reason,
            visible=row.work_id in visible,
            people=row.people,
            likes=row.likes,
            comments=row.comments,
            saves=row.saves,
            reposts=row.reposts,
            score=round(row.score, 1),
        )


class Candidate(Votes):
    work_id: uuid.UUID
    title: str
    author: str
    published_at: datetime
    # Enough people responded for it to win by itself.
    enough: bool


class MarkOut(BaseModel):
    work_id: uuid.UUID
    title: str
    author: str
    kind: MarkKind
    reason: str
    created_at: datetime

    @classmethod
    def of(cls, row: ShowcaseMark, title: str, author: str) -> "MarkOut":
        return cls(
            work_id=row.work_id,
            title=title,
            author=author,
            kind=MarkKind(row.kind),
            reason=row.reason,
            created_at=row.created_at,
        )


class WorkMarkOut(BaseModel):
    kind: MarkKind | None
    reason: str


class ShowcaseAdmin(BaseModel):
    day: PickOut
    week: PickOut
    # Editors' picks for the days and weeks to come.
    upcoming: list[PickOut]
    chosen: list[MarkOut]
    excluded: list[MarkOut]
    # For a day; a week asks for more.
    min_people: int
    min_people_week: int
    min_likes: int


class SetPick(In):
    work_id: uuid.UUID
    reason: str = Field(min_length=3, max_length=500)


class SetMark(In):
    kind: MarkKind
    reason: str = Field(min_length=3, max_length=500)
