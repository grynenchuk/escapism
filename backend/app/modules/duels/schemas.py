from datetime import datetime
from typing import Literal

from pydantic import Field

from app.api.schemas import In
from app.modules.publications.schemas import AuthorOut

DuelPhase = Literal["pending", "expired", "declined", "cancelled", "writing", "voting", "finished"]
# no_contest: someone wrote nothing. few_votes: too few readers for a winner to be counted.
DuelOutcome = Literal["win", "draw", "few_votes", "no_contest"]


class ChallengeIn(In):
    opponent_slug: str = Field(min_length=1, max_length=80)
    theme: str = Field(min_length=3, max_length=180)
    message: str = Field("", max_length=500)
    writing_days: int = Field(3, ge=1, le=14)


class DuelTextIn(In):
    title: str = Field(min_length=1, max_length=180)
    body: str = Field(min_length=1, max_length=10_000)


class DuelVoteIn(In):
    author_slug: str = Field(min_length=1, max_length=80)


class DuelTextOut(In):
    author_slug: str
    title: str
    body: str


class DuelOut(In):
    id: str
    theme: str
    message: str
    phase: DuelPhase
    writing_days: int
    challenger: AuthorOut
    opponent: AuthorOut
    created_at: datetime
    respond_by: datetime
    writing_close_at: datetime | None
    voting_close_at: datetime | None
    # Who has handed in a text. The texts themselves stay sealed until voting.
    submitted: list[str]
    texts: list[DuelTextOut]
    my_role: Literal["challenger", "opponent"] | None
    my_vote: str | None
    can_vote: bool
    can_moderate: bool
    # Counted only when the duel is over.
    votes: dict[str, int] | None
    outcome: DuelOutcome | None
    winner: str | None
    min_votes: int
