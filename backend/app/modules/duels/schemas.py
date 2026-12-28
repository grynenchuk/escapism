from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import Field

from app.api.schemas import In
from app.modules.duels.models import MAX_TEAM
from app.modules.publications.schemas import AuthorOut

DuelPhase = Literal["pending", "expired", "declined", "cancelled", "writing", "voting", "finished"]
# no_contest: someone wrote nothing. few_votes: too few readers for a winner to be counted.
DuelOutcome = Literal["win", "draw", "few_votes", "no_contest"]
ThemePhase = Literal["upcoming", "writing", "voting", "finished"]
RankingPeriod = Literal["month", "year", "all"]

Slug = Annotated[str, Field(min_length=1, max_length=80)]


# What one may put on a duel, in Sparks.
Stake = Literal[0, 10, 50, 100]


class AnswerIn(In):
    """A rival's text, sent with the answer: nothing else is left to do then."""

    title: str = Field("", max_length=180)
    body: str = Field("", max_length=10_000)


class ChallengeIn(AnswerIn):
    opponent_slug: str = Field(min_length=1, max_length=80)
    theme: str = Field(min_length=3, max_length=180)
    message: str = Field("", max_length=500)
    writing_days: int = Field(3, ge=1, le=14)
    team_size: int = Field(1, ge=1, le=MAX_TEAM)
    # The rest of the challenger's own team.
    teammates: list[Slug] = Field(default_factory=list, max_length=MAX_TEAM - 1)
    stake: Stake = 0


class CallIn(AnswerIn):
    """A challenge to anyone."""

    theme: str = Field(min_length=3, max_length=180)
    message: str = Field("", max_length=500)
    writing_days: int = Field(3, ge=1, le=14)
    stake: Stake = 0


class CallOut(In):
    id: str
    author: AuthorOut
    theme: str
    message: str
    writing_days: int
    stake: int
    created_at: datetime
    expires_at: datetime
    mine: bool
    can_moderate: bool


class AcceptIn(AnswerIn):
    # From the captain who is called: the rest of their team.
    teammates: list[Slug] = Field(default_factory=list, max_length=MAX_TEAM - 1)


class MemberIn(In):
    slug: Slug


class DuelTextIn(In):
    title: str = Field(min_length=1, max_length=180)
    body: str = Field(min_length=1, max_length=10_000)


class DuelVoteIn(In):
    author_slug: str = Field(min_length=1, max_length=80)


class DuelTextOut(In):
    author_slug: str
    title: str
    body: str


class DuelMemberOut(In):
    author: AuthorOut
    side: Literal["challenger", "opponent"]
    captain: bool
    accepted: bool


class DuelOut(In):
    id: str
    theme: str
    message: str
    phase: DuelPhase
    writing_days: int
    team_size: int
    stake: int
    # The captains. Votes and the winner are named by them.
    challenger: AuthorOut
    opponent: AuthorOut
    members: list[DuelMemberOut]
    created_at: datetime
    respond_by: datetime
    writing_close_at: datetime | None
    voting_close_at: datetime | None
    # Who has handed in a text. The texts themselves stay sealed until voting.
    submitted: list[str]
    texts: list[DuelTextOut]
    my_role: Literal["challenger", "opponent"] | None
    can_answer: bool
    # A captain gathering their team: may call people to it and take a call back.
    can_gather: bool
    my_vote: str | None
    can_vote: bool
    # A member may still rewrite their text: voting has started and nobody has voted yet.
    can_edit: bool
    can_moderate: bool
    # By captain's slug, from the moment voting starts. The winner is named only when it is over.
    votes: dict[str, int] | None
    outcome: DuelOutcome | None
    winner: str | None
    min_votes: int


class VoterOut(In):
    author: AuthorOut
    # Whether they have an author's page to link to.
    public: bool


class VotersOut(In):
    """Who voted for the viewer's side: names only once bought."""

    price: int
    count: int
    voters: list[VoterOut] | None


class RankingRow(In):
    author: AuthorOut
    place: int
    score: float
    wins: int
    draws: int


class RankingOut(In):
    items: list[RankingRow]
    # The viewer's own line, also when it is below the ones listed.
    mine: RankingRow | None


class ThemeIn(In):
    # Any day of the week it is for.
    week: date
    title: str = Field(min_length=3, max_length=180)
    description: str = Field("", max_length=500)


class ThemeEntryOut(In):
    author: AuthorOut
    title: str
    body: str
    # Counted only when the week is over.
    votes: int | None
    best: bool


class ThemeOut(In):
    id: str
    week: date
    title: str
    description: str
    phase: ThemePhase
    writing_close_at: datetime
    voting_close_at: datetime
    # Who has written, first to last. What they wrote stays sealed until voting.
    authors: list[AuthorOut]
    winners: list[AuthorOut]
    outcome: DuelOutcome | None
    min_votes: int
    joined: bool
    can_write: bool
    can_vote: bool
    can_moderate: bool


class ThemeDetail(ThemeOut):
    # While writing, only the viewer's own.
    entries: list[ThemeEntryOut]
    my_vote: str | None


class ThemesOut(In):
    current: list[ThemeOut]
    previous: list[ThemeOut]
    # Only for those who set the themes.
    upcoming: list[ThemeOut]
    can_manage: bool
