"""Responses of the analytics module. A null number means "cannot be known", never zero."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.modules.analytics.period import Bucket

MetricKey = Literal[
    "registrations",
    "active_users",
    "new_authors",
    "publications",
    "views",
    "readers",
    "discussions",
    "comments",
    "reactions",
    "follows",
    "work_likes",
    "work_saves",
    "visits",
]
WorkSort = Literal["views", "readers", "comments", "reactions", "engagement", "newest"]
AuthorSort = Literal["publications", "new_works", "readers", "views", "followers", "engagement"]


class Row(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PeriodOut(BaseModel):
    start: date
    end: date
    previous_start: date
    previous_end: date
    bucket: Bucket


class Point(BaseModel):
    date: date
    value: int | None


class Metric(BaseModel):
    key: MetricKey
    value: int | None
    previous: int | None
    series: list[Point]
    # The first day this is recorded from; null for what is known for all time, or not recorded yet.
    tracked_since: date | None
    tracked: bool


class Slice(BaseModel):
    label: str
    value: int


class Totals(BaseModel):
    users: int
    authors: int
    works_published: int
    works_draft: int
    works_hidden: int
    posts_hidden: int
    publishing_restricted: int
    active_contests: int


class Person(Row):
    id: uuid.UUID
    alias: str
    created_at: datetime


class RecentWork(Row):
    id: uuid.UUID
    title: str
    author: str
    published_at: datetime


class WorkRow(Row):
    id: uuid.UUID
    slug: str
    title: str
    format: str
    published_at: datetime
    author: str
    author_id: uuid.UUID
    category: str | None
    views: int
    readers: int
    comments: int
    reactions: int
    shares: int
    likes: int
    saves: int
    # Comments, reactions and shares per hundred readers; null with too few readers.
    engagement: float | None


class AuthorRow(Row):
    user_id: uuid.UUID
    alias: str
    slug: str
    works: int
    new_works: int
    last_published_at: datetime
    views: int
    readers: int
    comments: int
    reactions: int
    followers: int
    engagement: float | None


class Dashboard(BaseModel):
    period: PeriodOut
    metrics: list[Metric]
    totals: Totals
    formats: list[Slice]
    genres: list[Slice]
    # Person-days of activity, Monday first; null while activity is not recorded.
    weekdays: list[int] | None
    latest_users: list[Person]
    latest_works: list[RecentWork]
    top_works: list[WorkRow]
    top_authors: list[AuthorRow]
    failed_jobs: int


class Retention(BaseModel):
    days: int
    # Registrations old enough to be asked about, and how many of them came back.
    eligible: int
    returned: int


class Audience(BaseModel):
    period: PeriodOut
    metrics: list[Metric]
    totals: Totals
    daily_active: int | None
    weekly_active: int | None
    monthly_active: int | None
    returning_users: int | None
    retention: list[Retention]


class AuthorSummary(BaseModel):
    authors: int
    new_authors: int
    active_authors: int
    quiet_authors: int
    without_works: int
    works: int
    views: int


class Authors(BaseModel):
    period: PeriodOut
    summary: AuthorSummary
    growth: Metric
    items: list[AuthorRow]
    total: int
    views_tracked_since: date | None
    min_readers: int
    quiet_days: int


class Works(BaseModel):
    period: PeriodOut
    totals: Totals
    formats: list[Slice]
    genres: list[Slice]
    publications: Metric
    items: list[WorkRow]
    total: int
    views_tracked_since: date | None
    min_readers: int


class ReaderSummary(BaseModel):
    members: int
    new_members: int
    returning: int
    member_views: int
    guest_views: int
    one_work: int
    few_works: int
    many_works: int


class Readers(BaseModel):
    period: PeriodOut
    metrics: list[Metric]
    summary: ReaderSummary
    genres: list[Slice]
    top_works: list[WorkRow]
    views_tracked_since: date | None


class Participation(BaseModel):
    readers: int
    readers_interacted: int
    readers_authors: int
    commenters: int
    reactors: int
    publishers: int


class Feature(BaseModel):
    key: str
    actions: int
    people: int


class Economy(BaseModel):
    """Sparks moved in the period, all as positive numbers, and what people hold now."""

    rewarded: int
    spent: int
    granted: int
    deducted: int
    balance: int


class Engagement(BaseModel):
    period: PeriodOut
    metrics: list[Metric]
    active_users: int | None
    participation: Participation
    features: list[Feature]
    economy: Economy
    discussed_works: list[WorkRow]
    views_tracked_since: date | None


class Funnel(BaseModel):
    # Visits without an account, a person once a day, and those of them that opened the sign-up page.
    guest_visits: int
    sign_up_visits: int
    # Accounts created in the period, and how many of them have since read a work and done something.
    registered: int
    registered_read: int
    registered_acted: int


class ReadThrough(BaseModel):
    # Views whose page reported back, how many of them reached the end, and the usual time on a text.
    measured: int
    finished: int
    average_seconds: int | None


class Traffic(BaseModel):
    period: PeriodOut
    metrics: list[Metric]
    page_views: int
    guest_visits: int
    member_visits: int
    sections: list[Slice]
    sources: list[Slice]
    devices: list[Slice]
    browsers: list[Slice]
    # Visits by the Kyiv hour a section was first opened, 0 to 23.
    hours: list[int]
    funnel: Funnel
    reading: ReadThrough
    visits_tracked_since: date | None


class ErrorRow(BaseModel):
    message: str
    source: str
    section: str
    browser: str
    times: int
    last_day: date


class SpeedRow(BaseModel):
    # Null for all sections together.
    section: str | None = None
    metric: str
    p75: int
    samples: int


class SearchRow(BaseModel):
    scope: str
    query: str
    times: int
    empty: int


class RouteRow(BaseModel):
    route: str
    calls: int
    average_ms: int
    slow: int
    failed: int


class Health(BaseModel):
    period: PeriodOut
    error_count: int
    errors: list[ErrorRow]
    speed: list[SpeedRow]
    speed_by_section: list[SpeedRow]
    searches: list[SearchRow]
    missed_searches: list[SearchRow]
    api: list[RouteRow]
    slow_ms: int
    keep_days: int


class ContestRow(Row):
    slug: str
    title: str
    participants: int
    entries: int
    ballots: int


class Contests(BaseModel):
    total: int
    drafts: int
    cancelled: int
    active: int
    finished: int
    confirmed: int
    entries: int
    participants: int
    ballots: int
    average_participants: float | None
    top: list[ContestRow]
    awards: list[Slice]
