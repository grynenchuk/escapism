"""API shapes of statistics, achievements and the honours of an author's page."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import Field

from app.api.schemas import In
from app.modules.achievements.models import Achievement, Rarity
from app.modules.achievements.rules import METRICS, REWARDS, Progress, series
from app.modules.awards.schemas import AwardOut
from app.modules.certificates.schemas import CertificateOut
from app.modules.titles.schemas import Condition, UserTitleOut

Icon = Literal[
    "feather",
    "book",
    "scroll",
    "library",
    "flame",
    "trophy",
    "users",
    "calendar",
    "star",
    "crown",
    "bookmark",
    "compass",
    "dice",
    "drama",
    "eye",
    "gem",
    "gift",
    "heart",
    "mail",
    "medal",
    "megaphone",
    "message",
    "moon",
    "party",
    "quote",
    "sparkles",
    "sunrise",
    "swords",
]
Text = Annotated[str, Field(min_length=1, max_length=120)]


class ProgressOut(In):
    metric: str
    label: str
    value: int
    threshold: int

    @classmethod
    def of(cls, item: Progress) -> "ProgressOut":
        return cls(metric=item.metric, label=METRICS[item.metric], value=item.value, threshold=item.threshold)


class AchievementItemOut(In):
    """One achievement on an author's page, earned or still ahead."""

    id: uuid.UUID
    title: str
    description: str
    meaning: str
    category: str
    icon: str
    rarity: Rarity
    earned_at: datetime | None
    # Empty once earned.
    progress: list[ProgressOut]
    # Sparks paid when it is earned.
    reward: int
    # How many of the active users hold it, in percent.
    share: float
    # Rules about the same single number are steps of one ladder; null for the others.
    series: str | None
    goal: int | None

    @classmethod
    def of(
        cls, row: Achievement, share: float, earned_at: datetime | None, progress: list[Progress]
    ) -> "AchievementItemOut":
        step = series(row.conditions)
        return cls(
            id=row.id,
            title=row.title,
            description=row.description,
            meaning=row.meaning,
            category=row.category,
            icon=row.icon,
            rarity=Rarity(row.rarity),
            earned_at=earned_at,
            progress=[ProgressOut.of(item) for item in progress],
            reward=REWARDS[row.rarity],
            share=share,
            series=step[0] if step else None,
            goal=step[1] if step else None,
        )


class NextRankOut(In):
    """The closest rank still ahead."""

    name: str
    description: str
    progress: list[ProgressOut]


class MonthOut(In):
    month: str
    works: int


class StatsOut(In):
    works: int
    poems: int
    prose: int
    words: int
    contests: int
    wins: int
    awards: int
    achievements: int
    active_days: int
    activity: list[MonthOut]


class HonoursOut(In):
    primary_title: UserTitleOut | None
    top_award: AwardOut | None
    awards: list[AwardOut]
    # Every valid one: for awards and for achievements alike.
    certificates: list[CertificateOut]
    next_rank: NextRankOut | None
    stats: StatsOut
    achievements: list[AchievementItemOut]
    titles: list[UserTitleOut]
    # True when the viewer is the author.
    mine: bool
    hide_locked: bool


class HonoursSettings(In):
    hide_locked: bool | None = None
    primary_title_id: uuid.UUID | None = None


class AchievementIn(In):
    code: str = Field(pattern=r"^[a-z0-9_]{2,60}$")
    title: Text
    description: str = Field("", max_length=400)
    meaning: str = Field("", max_length=600)
    category: str = Field(min_length=1, max_length=40)
    icon: Icon = "feather"
    rarity: Rarity = Rarity.COMMON
    conditions: list[Condition] = Field(min_length=1, max_length=8)
    position: int = Field(0, ge=0, le=10_000)
    is_active: bool = True


class AchievementUpdate(In):
    title: Text | None = None
    description: str | None = Field(None, max_length=400)
    meaning: str | None = Field(None, max_length=600)
    category: str | None = Field(None, min_length=1, max_length=40)
    icon: Icon | None = None
    rarity: Rarity | None = None
    conditions: list[Condition] | None = Field(None, min_length=1, max_length=8)
    position: int | None = Field(None, ge=0, le=10_000)
    is_active: bool | None = None
    archived: bool | None = None


class AchievementAdminOut(In):
    id: uuid.UUID
    code: str
    title: str
    description: str
    meaning: str
    category: str
    icon: str
    rarity: Rarity
    conditions: list[Condition]
    position: int
    is_active: bool
    archived: bool
    holders: int

    @classmethod
    def of(cls, row: Achievement, holders: int) -> "AchievementAdminOut":
        return cls(
            id=row.id,
            code=row.code,
            title=row.title,
            description=row.description,
            meaning=row.meaning,
            category=row.category,
            icon=row.icon,
            rarity=Rarity(row.rarity),
            conditions=[Condition(**c) for c in row.conditions],
            position=row.position,
            is_active=row.is_active,
            archived=row.archived_at is not None,
            holders=holders,
        )


class MetricOut(In):
    code: str
    label: str
