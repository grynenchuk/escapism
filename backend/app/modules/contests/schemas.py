"""API shapes for contests."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, Field

from app.api.schemas import In
from app.modules.communities.schemas import ProfileSlug
from app.modules.contests.models import (
    Contest,
    ContestAward,
    ContestBallot,
    ContestEntry,
    ContestStatus,
    EntryStatus,
)
from app.modules.publications.schemas import AuthorOut

ContestPhase = Literal["upcoming", "submissions", "voting", "finished"]
Points = Annotated[int, Field(ge=1, le=100)]
MaxEntries = Annotated[int, Field(ge=1, le=3)]
MaxParticipants = Annotated[int, Field(ge=1, le=100_000)]


class ContestCreate(In):
    """A draft. Publishing needs the description and all three dates."""

    title: str = Field(min_length=1, max_length=180)
    description: str = Field("", max_length=10_000)
    submissions_open_at: AwareDatetime | None = None
    submissions_close_at: AwareDatetime | None = None
    voting_close_at: AwareDatetime | None = None
    points_first: Points = 3
    points_second: Points = 2
    points_third: Points = 1
    max_entries_per_author: MaxEntries = 1
    max_participants: MaxParticipants | None = None


class ContestUpdate(In):
    """A field that is left out stays as it is. Null clears a draft's dates, or `max_participants`."""

    title: str | None = Field(None, min_length=1, max_length=180)
    description: str | None = Field(None, max_length=10_000)
    submissions_open_at: AwareDatetime | None = None
    submissions_close_at: AwareDatetime | None = None
    voting_close_at: AwareDatetime | None = None
    points_first: Points | None = None
    points_second: Points | None = None
    points_third: Points | None = None
    max_entries_per_author: MaxEntries | None = None
    max_participants: MaxParticipants | None = None
    # Hands the contest to someone else. Administrators only.
    curator_slug: ProfileSlug | None = None


class EntryCreate(In):
    title: str = Field(min_length=1, max_length=180)
    body: str = Field(min_length=1, max_length=20_000)


class EntryUpdate(In):
    title: str | None = Field(None, min_length=1, max_length=180)
    body: str | None = Field(None, min_length=1, max_length=20_000)


class EntryRemoval(In):
    """The curator says why; an author taking their own entry back needs no reason."""

    reason: str = Field("", max_length=500)


class Ballot(In):
    """Entry ids by place. With fewer than three entries by others, only as many as there are."""

    first: uuid.UUID
    second: uuid.UUID | None = None
    third: uuid.UUID | None = None


class BallotOut(In):
    first: uuid.UUID | None
    second: uuid.UUID | None
    third: uuid.UUID | None

    @classmethod
    def of(cls, row: ContestBallot) -> "BallotOut":
        return cls(first=row.first_entry_id, second=row.second_entry_id, third=row.third_entry_id)


class ContestOut(In):
    id: uuid.UUID
    slug: str
    title: str
    description: str
    status: ContestStatus
    phase: ContestPhase
    curator: AuthorOut
    curator_id: uuid.UUID
    submissions_open_at: datetime | None
    submissions_close_at: datetime | None
    voting_close_at: datetime | None
    points_first: int
    points_second: int
    points_third: int
    max_entries_per_author: int
    max_participants: int | None
    entries_count: int
    my_entries_count: int
    my_ballot: BallotOut | None
    can_manage: bool
    created_at: datetime
    updated_at: datetime

    @classmethod
    def of(
        cls,
        row: Contest,
        *,
        phase: ContestPhase,
        entries: int,
        my_entries: int,
        ballot: ContestBallot | None,
        can_manage: bool,
    ) -> "ContestOut":
        return cls(
            id=row.id,
            slug=row.slug,
            title=row.title,
            description=row.description,
            status=ContestStatus(row.status),
            phase=phase,
            curator=AuthorOut.of(row.curator),
            curator_id=row.curator_id,
            submissions_open_at=row.submissions_open_at,
            submissions_close_at=row.submissions_close_at,
            voting_close_at=row.voting_close_at,
            points_first=row.points_first,
            points_second=row.points_second,
            points_third=row.points_third,
            max_entries_per_author=row.max_entries_per_author,
            max_participants=row.max_participants,
            entries_count=entries,
            my_entries_count=my_entries,
            my_ballot=BallotOut.of(ballot) if ballot else None,
            can_manage=can_manage,
            created_at=row.created_at,
            updated_at=row.updated_at,
        )


class EntryOut(In):
    id: uuid.UUID
    title: str
    body: str
    author: AuthorOut
    status: EntryStatus
    # Told only to the author and to those who run the contest.
    removed_reason: str | None
    mine: bool
    created_at: datetime

    @classmethod
    def of(cls, row: ContestEntry, *, mine: bool, manages: bool) -> "EntryOut":
        return cls(
            id=row.id,
            title=row.title,
            body=row.body,
            author=AuthorOut.of(row.author),
            status=EntryStatus(row.status),
            removed_reason=row.removed_reason if mine or manages else None,
            mine=mine,
            created_at=row.created_at,
        )


class ResultOut(In):
    # Null for an entry that got no points.
    place: int | None
    points: int
    first_places: int
    second_places: int
    entry: EntryOut


class ResultsOut(In):
    ballots_count: int
    items: list[ResultOut]


class AwardOut(In):
    id: uuid.UUID
    contest_title: str
    # Null once the contest is gone.
    contest_slug: str | None
    entry_title: str
    place: int
    points: int
    created_at: datetime

    @classmethod
    def of(cls, row: ContestAward, slug: str | None) -> "AwardOut":
        return cls(
            id=row.id,
            contest_title=row.contest_title,
            contest_slug=slug,
            entry_title=row.entry_title,
            place=row.place,
            points=row.points,
            created_at=row.created_at,
        )
