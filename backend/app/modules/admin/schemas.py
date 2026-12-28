"""Requests and responses of the administration's lists and cards."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.api.schemas import In
from app.modules.analytics.schemas import Point
from app.modules.audit.schemas import AuditEntryOut
from app.modules.awards.schemas import AwardOut
from app.modules.publications.models import Work, WorkFormat, WorkStatus
from app.modules.social.models import Post, PostStatus
from app.modules.titles.schemas import UserTitleOut
from app.modules.users.appearance import public_appearance

WorkState = Literal["published", "draft", "hidden"]
AdminWorkSort = Literal["newest", "oldest", "published", "views", "title"]
PostType = Literal["post", "reply"]


class Reason(In):
    reason: str = Field(min_length=3, max_length=500)


class CategoryChange(In):
    category_id: str = Field(max_length=90)


class AdminWork(BaseModel):
    id: uuid.UUID
    slug: str
    title: str
    format: WorkFormat
    state: WorkState
    author_id: uuid.UUID
    author: str
    category_id: str | None
    category: str | None
    view_count: int
    word_count: int
    created_at: datetime
    published_at: datetime | None
    hidden_at: datetime | None
    hidden_reason: str | None

    @classmethod
    def of(cls, work: Work) -> "AdminWork":
        state: WorkState = (
            "hidden" if work.hidden_at else "published" if work.status == WorkStatus.PUBLISHED else "draft"
        )
        return cls(
            id=work.id,
            slug=work.slug,
            title=work.title,
            format=WorkFormat(work.format),
            state=state,
            author_id=work.author_id,
            author=work.author.alias,
            category_id=work.category_id,
            category=work.category.label if work.category else None,
            view_count=work.view_count,
            word_count=work.word_count,
            created_at=work.created_at,
            published_at=work.published_at,
            hidden_at=work.hidden_at,
            hidden_reason=work.hidden_reason,
        )


class Text(BaseModel):
    title: str
    body: str


class WorkCardAdmin(BaseModel):
    work: AdminWork
    # The text and the published chapters. Empty for a draft: it is the author's alone until published.
    texts: list[Text]
    views: list[Point]
    views_tracked_since: date | None
    history: list[AuditEntryOut]


class AdminPost(BaseModel):
    id: uuid.UUID
    kind: PostType
    body: str
    title: str | None
    hidden: bool
    author_id: uuid.UUID
    author: str
    author_appearance: dict[str, str]
    work_id: uuid.UUID | None
    work_title: str | None
    parent_id: uuid.UUID | None
    published_at: datetime | None

    @classmethod
    def of(cls, post: Post) -> "AdminPost":
        return cls(
            id=post.id,
            kind="reply" if post.parent_id else "post",
            body=post.body,
            title=post.title,
            hidden=post.status == PostStatus.HIDDEN,
            author_id=post.user_id,
            author=post.author.alias,
            author_appearance=public_appearance(post.author.appearance, post.author.premium_until),
            work_id=post.work_id,
            work_title=post.work.title if post.work else None,
            parent_id=post.parent_id,
            published_at=post.published_at,
        )


class AdminCategory(BaseModel):
    id: str
    label: str
    parent_id: str | None
    position: int
    works: int
    fixed: bool


class NewCategory(In):
    label: str = Field(min_length=2, max_length=100)
    parent_id: str | None = Field(None, max_length=90)


class CategoryUpdate(In):
    label: str | None = Field(None, min_length=2, max_length=100)
    position: int | None = Field(None, ge=0, le=10_000)


class JobRow(BaseModel):
    id: uuid.UUID
    kind: str
    attempts: int
    last_error: str | None
    created_at: datetime
    finished_at: datetime | None


class CheckRow(BaseModel):
    code: str
    title: str
    level: Literal["ok", "warn", "bad"]
    detail: str


class ServerError(BaseModel):
    message: str
    place: str
    times: int
    first: datetime
    last: datetime


class BackupRow(BaseModel):
    name: str
    size: int
    created_at: datetime


class System(BaseModel):
    checks: list[CheckRow]
    errors: list[ServerError]
    database: str
    redis: str
    pending_jobs: int
    failed: list[JobRow]
    failed_total: int


class ContestPart(BaseModel):
    slug: str
    title: str
    entries: int


class AchievementCount(BaseModel):
    earned: int


class UserWorks(BaseModel):
    published: int
    drafts: int
    hidden: int


class UserActivity(BaseModel):
    bio: str
    is_public: bool
    publishing_restricted: bool
    publishing_restriction_reason: str | None
    works: UserWorks
    recent_works: list[AdminWork]
    posts: int
    reactions_given: int
    followers: int
    following: int
    active_days_30: int
    contests: list[ContestPart]
    awards: list[AwardOut]
    titles: list[UserTitleOut]
    # What the administration did to this account, and what this account did. Null without `audit.view`.
    history: list[AuditEntryOut] | None
    actions: list[AuditEntryOut] | None
