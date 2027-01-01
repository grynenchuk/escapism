"""API shapes for contests."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, Field, StringConstraints

from app.api.schemas import In, Lines
from app.modules.communities.schemas import ProfileSlug
from app.modules.contests.models import (
    Contest,
    ContestBallot,
    ContestEntry,
    ContestJudge,
    ContestQualification,
    ContestScope,
    ContestStatus,
    EntryStatus,
    JudgeStatus,
    Judging,
    QualificationKind,
    QualificationLevel,
    QualificationStatus,
    ResultsVisibility,
)
from app.modules.publications.schemas import AuthorOut

ContestPhase = Literal["upcoming", "submissions", "voting", "finished"]
EnterBlock = Literal[
    "closed", "sign_in", "judge", "organizer", "not_member", "not_following", "limit_reached", "full"
]
# What can be chosen for a new contest; `public` is only what old contests are.
NewScope = Literal["community", "followers", "official"]
Points = Annotated[int, Field(ge=1, le=100)]
MaxEntries = Annotated[int, Field(ge=1, le=3)]
MaxParticipants = Annotated[int, Field(ge=1, le=100_000)]


Nomination = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Nominations = Annotated[list[Nomination], Field(max_length=20)]


class Criterion(In):
    name: str = Field(min_length=1, max_length=80)
    max: int = Field(10, ge=1, le=100)
    weight: int = Field(1, ge=1, le=100)


Criteria = Annotated[list[Criterion], Field(max_length=10)]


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
    scope: NewScope = "followers"
    community_slug: ProfileSlug | None = None  # required for a community's contest
    category_id: str | None = Field(None, max_length=90)
    rules: str = Field("", max_length=10_000)
    requirements: str = Field("", max_length=5_000)
    nominations: Nominations = Field(default_factory=list)
    judging: Judging = Judging.READERS
    criteria: Criteria = Field(default_factory=list)
    judges_per_entry: int | None = Field(None, ge=1, le=20)
    anonymous: bool = True
    held_at: AwareDatetime | None = None
    results_announce_at: AwareDatetime | None = None
    results_visibility: ResultsVisibility = ResultsVisibility.PUBLIC
    # Invited together with the draft; only for a jury's contest.
    judges: list[ProfileSlug] = Field(default_factory=list, max_length=20)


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
    scope: NewScope | None = None  # drafts only, as is the community
    community_slug: ProfileSlug | None = None
    category_id: str | None = Field(None, max_length=90)
    rules: str | None = Field(None, max_length=10_000)
    requirements: str | None = Field(None, max_length=5_000)
    nominations: Nominations | None = None
    judging: Judging | None = None
    criteria: Criteria | None = None
    judges_per_entry: int | None = Field(None, ge=1, le=20)
    anonymous: bool | None = None
    held_at: AwareDatetime | None = None
    results_announce_at: AwareDatetime | None = None
    results_visibility: ResultsVisibility | None = None
    # Hands the contest to someone else. Administrators only.
    curator_slug: ProfileSlug | None = None


class EntryCreate(In):
    title: str = Field(min_length=1, max_length=180)
    body: Lines = Field(min_length=1, max_length=20_000)


class EntryUpdate(In):
    title: str | None = Field(None, min_length=1, max_length=180)
    body: Lines | None = Field(None, min_length=1, max_length=20_000)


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


class CommunityRef(In):
    id: uuid.UUID
    slug: str
    name: str


class CategoryRef(In):
    id: str
    label: str


class Viewing(In):
    """What one viewer is to one contest."""

    entries: int
    participants: int
    my_entries: int
    ballot: BallotOut | None
    can_manage: bool
    enter_block: EnterBlock | None
    can_vote: bool
    judge_status: JudgeStatus | None
    can_offer_to_judge: bool
    community: CommunityRef | None


class ContestOut(In):
    id: uuid.UUID
    slug: str
    title: str
    description: str
    status: ContestStatus
    phase: ContestPhase
    # Null once the organiser deleted their account.
    curator: AuthorOut | None
    curator_id: uuid.UUID | None
    scope: ContestScope
    community: CommunityRef | None
    category: CategoryRef | None
    rules: str
    requirements: str
    nominations: list[str]
    judging: Judging
    criteria: list[Criterion]
    judges_per_entry: int | None
    anonymous: bool
    held_at: datetime | None
    results_announce_at: datetime | None
    results_visibility: ResultsVisibility
    results_announced: bool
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
    participants_count: int
    # Why the viewer cannot send a poem now; null when they can.
    enter_block: EnterBlock | None
    can_vote: bool
    judge_status: JudgeStatus | None
    # Premium only: the viewer may ask the organiser for a place on the jury.
    can_offer_to_judge: bool
    results_confirmed_at: datetime | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def of(cls, row: Contest, *, phase: ContestPhase, announced: bool, viewer: Viewing) -> "ContestOut":
        return cls(
            id=row.id,
            slug=row.slug,
            title=row.title,
            description=row.description,
            status=ContestStatus(row.status),
            phase=phase,
            curator=AuthorOut.of(row.curator) if row.curator else None,
            curator_id=row.curator_id,
            scope=ContestScope(row.scope),
            community=viewer.community,
            category=CategoryRef(id=row.category.id, label=row.category.label) if row.category else None,
            rules=row.rules,
            requirements=row.requirements,
            nominations=row.nominations,
            judging=Judging(row.judging),
            criteria=[Criterion(**item) for item in row.criteria],
            judges_per_entry=row.judges_per_entry,
            anonymous=row.anonymous,
            held_at=row.held_at,
            results_announce_at=row.results_announce_at,
            results_visibility=ResultsVisibility(row.results_visibility),
            results_announced=announced,
            submissions_open_at=row.submissions_open_at,
            submissions_close_at=row.submissions_close_at,
            voting_close_at=row.voting_close_at,
            points_first=row.points_first,
            points_second=row.points_second,
            points_third=row.points_third,
            max_entries_per_author=row.max_entries_per_author,
            max_participants=row.max_participants,
            entries_count=viewer.entries,
            my_entries_count=viewer.my_entries,
            my_ballot=viewer.ballot,
            can_manage=viewer.can_manage,
            participants_count=viewer.participants,
            enter_block=viewer.enter_block,
            can_vote=viewer.can_vote,
            judge_status=viewer.judge_status,
            can_offer_to_judge=viewer.can_offer_to_judge,
            results_confirmed_at=row.results_confirmed_at,
            created_at=row.created_at,
            updated_at=row.updated_at,
        )


class EntryOut(In):
    id: uuid.UUID
    title: str
    body: Lines
    # Hidden from judges when judging is anonymous.
    author: AuthorOut | None
    status: EntryStatus
    # Told only to the author and to those who run the contest.
    removed_reason: str | None
    mine: bool
    created_at: datetime

    @classmethod
    def of(cls, row: ContestEntry, *, mine: bool, manages: bool, nameless: bool = False) -> "EntryOut":
        return cls(
            id=row.id,
            title=row.title,
            body=row.body,
            author=None if nameless and not (mine or manages) else AuthorOut.of(row.author),
            status=EntryStatus(row.status),
            removed_reason=row.removed_reason if mine or manages else None,
            mine=mine,
            created_at=row.created_at,
        )


class SummaryWinner(In):
    # Null for a recognition that is not a place.
    place: int | None
    award: str
    work: str
    author: AuthorOut | None
    # Ballot points, or the jury's mean mark out of 100.
    points: float


class ContestSummary(In):
    """The outcome of a contest as a post tells it."""

    slug: str
    title: str
    judging: Judging
    participants: int
    works: int
    ballots_count: int
    judges: list[AuthorOut]
    winners: list[SummaryWinner]


class AnnouncementPlace(In):
    slug: str
    name: str
    # The post that already tells of the outcome there.
    post_id: uuid.UUID | None


class AnnouncementOut(In):
    summary: ContestSummary
    communities: list[AnnouncementPlace]


class AnnouncementCreate(In):
    community: str = Field(max_length=100)
    words: str = Field("", max_length=2000)


class AnnouncementDone(In):
    post_id: uuid.UUID


class ResultOut(In):
    # Null for an entry that got no points.
    place: int | None
    # Ballot points, or the jury's mean mark out of 100.
    points: float
    first_places: int
    second_places: int
    entry: EntryOut


class ResultsOut(In):
    ballots_count: int
    items: list[ResultOut]


class Decision(In):
    """One recognition the curator gives to one entry."""

    entry_id: uuid.UUID
    kind: Literal["place", "finalist", "jury", "audience"]
    place: int | None = Field(None, ge=1, le=100)
    nomination: str = Field("", max_length=120)
    # The award's name; a usual one is made when left empty.
    title: str = Field("", max_length=180)


class ConfirmResults(In):
    decisions: list[Decision] = Field(min_length=1, max_length=1000)
    # Give every other participant a certificate of taking part.
    participants: bool = False
    # Why the results are being corrected; required from the second confirmation on.
    reason: str = Field("", max_length=500)


class RevisionOut(In):
    revision: int
    actor: str
    reason: str
    created_at: datetime
    decisions: int


class DecisionsOut(In):
    """What the curator confirms: the confirmed decisions, or a proposal from the readers' ballots."""

    confirmed_at: datetime | None
    decisions: list[Decision]
    participants: bool
    entries: list[EntryOut]
    history: list[RevisionOut]


# Judges and scoring


class JudgeInvite(In):
    user: ProfileSlug


class JudgeAnswer(In):
    accept: bool


class Competence(In):
    category: CategoryRef | None  # null: any


class JudgeOut(In):
    judge: AuthorOut
    status: JudgeStatus
    competences: list[Competence]
    # How far they are; told only to those who run the contest.
    assigned: int | None
    scored: int | None

    @classmethod
    def of(
        cls,
        row: ContestJudge,
        competences: list[Competence],
        *,
        assigned: int | None = None,
        scored: int | None = None,
    ) -> "JudgeOut":
        return cls(
            judge=AuthorOut.of(row.profile),
            status=JudgeStatus(row.status),
            competences=competences,
            assigned=assigned,
            scored=scored,
        )


class ScoreInput(In):
    """One mark per criterion, in their order. With `recused`, the judge steps back from this poem."""

    marks: list[Annotated[int, Field(ge=0, le=100)]] = Field(default_factory=list, max_length=10)
    comment: str = Field("", max_length=2000)
    recused: bool = False


class ScoreOut(In):
    marks: list[int]
    total: float | None
    comment: str
    recused: bool
    revision: int
    created_at: datetime


class AssignedEntry(In):
    entry: EntryOut
    score: ScoreOut | None


class SheetScore(In):
    judge: str  # a name, or "Суддя N" for authors
    latest: ScoreOut
    # Earlier savings; told only to those who run the contest.
    history: list[ScoreOut]


class SheetRow(In):
    entry_id: uuid.UUID
    title: str
    scores: list[SheetScore]


# Qualifications


class QualificationRequest(In):
    kind: QualificationKind
    category_id: str | None = Field(None, max_length=90)  # judges only
    message: str = Field("", max_length=1000)


class QualificationGrant(In):
    user: ProfileSlug
    kind: QualificationKind
    level: QualificationLevel | None = None
    category_id: str | None = Field(None, max_length=90)
    note: str = Field("", max_length=500)


class QualificationDecision(In):
    approve: bool
    level: QualificationLevel | None = None
    note: str = Field("", max_length=500)


class QualificationRevocation(In):
    note: str = Field(min_length=3, max_length=500)


class QualificationOut(In):
    id: uuid.UUID
    user: AuthorOut
    kind: QualificationKind
    level: QualificationLevel | None
    category: CategoryRef | None
    status: QualificationStatus
    message: str
    note: str
    created_at: datetime
    decided_at: datetime | None

    @classmethod
    def of(cls, row: ContestQualification) -> "QualificationOut":
        category = row.category
        return cls(
            id=row.id,
            user=AuthorOut.of(row.profile),
            kind=QualificationKind(row.kind),
            level=QualificationLevel(row.level) if row.level else None,
            category=CategoryRef(id=category.id, label=category.label) if category else None,
            status=QualificationStatus(row.status),
            message=row.message,
            note=row.note,
            created_at=row.created_at,
            decided_at=row.decided_at,
        )


class ContestAccess(In):
    """What the signed-in person may organise, and why."""

    organizer_level: QualificationLevel | None
    communities: list[CommunityRef]
    followers: bool
    official: bool
    followers_running: int
    followers_limit: int | None  # null: no limit
    qualifications: list[QualificationOut]
