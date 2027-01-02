"""Validated request and response shapes for the public catalogue."""

import uuid
from datetime import datetime
from typing import Annotated, Literal, cast

from pydantic import Field

from app.api.schemas import In, Lines, Page
from app.modules.media.schemas import VoiceOut, media_url
from app.modules.publications import covers
from app.modules.publications.models import (
    Category,
    Chapter,
    ChapterStatus,
    Work,
    WorkFormat,
    WorkStatus,
)
from app.modules.shop.designs import FrameLook
from app.modules.users.appearance import public_appearance
from app.modules.users.models import Profile


class AuthorOut(In):
    alias: str
    slug: str
    # The cosmetics others see next to the name: badge, frame, icon, cover, effect.
    appearance: dict[str, str]

    @classmethod
    def of(cls, profile: Profile) -> "AuthorOut":
        return cls(
            alias=profile.alias,
            slug=profile.slug,
            appearance=public_appearance(profile.appearance, profile.premium_until),
        )


class CategoryOut(In):
    id: str
    slug: str
    label: str
    parent_id: str | None
    work_count: int

    @classmethod
    def of(cls, row: Category, work_count: int) -> "CategoryOut":
        return cls(
            id=row.id,
            slug=row.slug,
            label=row.label,
            parent_id=row.parent_id,
            work_count=work_count,
        )


class WorkCard(In):
    id: uuid.UUID
    slug: str
    format: WorkFormat
    title: str
    summary: str
    excerpt: str
    cover_url: str | None
    pinned: bool
    category: CategoryOut | None
    tags: list[str]
    author: AuthorOut
    published_at: datetime
    word_count: int
    minutes: int
    view_count: int

    @classmethod
    def of(cls, work: Work, category_count: int = 0) -> "WorkCard":
        return cls(
            id=work.id,
            slug=work.slug,
            format=WorkFormat(work.format),
            title=work.title,
            summary=work.summary,
            excerpt=work.excerpt,
            cover_url=covers.url(work.cover),
            pinned=work.pinned_at is not None,
            category=(CategoryOut.of(work.category, category_count) if work.category is not None else None),
            tags=[tag.name for tag in work.tags],
            author=AuthorOut.of(work.author),
            published_at=work.published_at,
            word_count=work.word_count,
            minutes=max(1, (work.word_count + 179) // 180),
            view_count=work.view_count,
        )


def voice_of(work: Work) -> VoiceOut | None:
    if work.voice_id is None:
        return None
    return VoiceOut(id=work.voice_id, url=media_url(work.voice_id), **work.voice)


class ChapterHead(In):
    id: uuid.UUID
    position: int
    title: str
    word_count: int


class WorkMarks(In):
    liked: bool
    saved: bool
    reposted: bool


class TinderOut(In):
    """How far the reader is towards the next reward of the Literary Tinder."""

    progress: int
    goal: int
    amount: int
    # Whether this like has just earned the reward.
    rewarded: bool = False


class AuthorWorkCard(WorkCard, WorkMarks):
    """A work on a person's page: also what readers made of it and the viewer's own marks."""

    like_count: int
    comment_count: int
    repost_count: int


FeedbackWanted = Literal["", "critique", "support", "ideas", "inspiration"]
# Empty, or a web address: it becomes a link on the work's page.
WebAddress = Annotated[str, Field(max_length=500, pattern=r"^(https?://\S+)?$")]


# The first three are free; the others are bought in the shop.
WorkFrame = Literal["", "line", "double", "angle"] | FrameLook
WorkAlign = Literal["", "left", "center", "right"]


class Edition(In):
    """What is known about a book beyond its text."""

    publication_mode: Literal["online", "external", "both"] = "online"
    publisher: str = Field("", max_length=180)
    edition_info: str = Field("", max_length=1000)
    isbn: str = Field("", max_length=32)
    purchase_url: WebAddress = ""
    reading_url: WebAddress = ""


class LikeOut(In):
    """Someone who liked a work or reacted to a post."""

    person: AuthorOut
    kind: str
    created_at: datetime


class WorkOpening(In):
    text: Lines


class WorkPage(WorkCard):
    body: Lines
    feedback_wanted: str
    edition: Edition
    voice: VoiceOut | None
    frame: WorkFrame
    align: WorkAlign
    line_align: WorkAlign
    chapters: list[ChapterHead]
    # Of the picture, so that a page can keep room for it before it comes.
    cover_width: int | None = None
    cover_height: int | None = None
    like_count: int
    liked: bool

    @classmethod
    def from_work(
        cls, work: Work, like_count: int, liked: bool, cover_size: tuple[int, int] | None = None
    ) -> "WorkPage":
        return cls(
            **WorkCard.of(work).model_dump(),
            cover_width=cover_size[0] if cover_size else None,
            cover_height=cover_size[1] if cover_size else None,
            like_count=like_count,
            liked=liked,
            body=work.body,
            feedback_wanted=work.feedback_wanted,
            edition=Edition(**work.edition),
            voice=voice_of(work),
            frame=cast(WorkFrame, work.frame),
            align=cast(WorkAlign, work.align),
            line_align=cast(WorkAlign, work.line_align),
            chapters=[
                ChapterHead(
                    id=chapter.id,
                    position=chapter.position,
                    title=chapter.title,
                    word_count=chapter.word_count,
                )
                for chapter in work.chapters
                if chapter.status == "published"
            ],
        )


class ChapterPage(In):
    id: uuid.UUID
    work_slug: str
    position: int
    title: str
    body: Lines
    word_count: int
    # Those of the book.
    frame: WorkFrame
    align: WorkAlign
    line_align: WorkAlign

    @classmethod
    def of(cls, chapter: Chapter) -> "ChapterPage":
        return cls(
            id=chapter.id,
            work_slug=chapter.work.slug,
            position=chapter.position,
            title=chapter.title,
            body=chapter.body,
            word_count=chapter.word_count,
            frame=cast(WorkFrame, chapter.work.frame),
            align=cast(WorkAlign, chapter.work.align),
            line_align=cast(WorkAlign, chapter.work.line_align),
        )


class WorkCreate(In):
    format: WorkFormat
    # Left empty, the work is unnamed.
    title: str = Field("", max_length=180)


class WorkUpdate(In):
    title: str | None = Field(None, max_length=180)
    summary: str | None = Field(None, max_length=800)
    body: Lines | None = Field(None, max_length=200_000)
    category_id: str | None = Field(None, max_length=90)
    tags: list[str] | None = Field(None, max_length=20)
    feedback_wanted: FeedbackWanted | None = None
    edition: Edition | None = None
    frame: WorkFrame | None = None
    align: WorkAlign | None = None
    line_align: WorkAlign | None = None


class ChapterCreate(In):
    title: str = Field("", max_length=180)


class ChapterUpdate(In):
    title: str | None = Field(None, max_length=180)
    body: Lines | None = Field(None, max_length=200_000)


class ChapterDraft(In):
    id: uuid.UUID
    position: int
    title: str
    body: Lines
    word_count: int
    status: ChapterStatus
    updated_at: datetime

    @classmethod
    def of(cls, chapter: Chapter) -> "ChapterDraft":
        return cls.model_validate(chapter, from_attributes=True)


class WorkDraft(In):
    id: uuid.UUID
    slug: str
    format: WorkFormat
    status: WorkStatus
    title: str
    # The author gave no name, and `title` is the first line.
    unnamed: bool
    summary: str
    body: Lines
    category_id: str | None
    tags: list[str]
    feedback_wanted: FeedbackWanted
    edition: Edition
    cover_url: str | None
    voice: VoiceOut | None
    frame: WorkFrame
    align: WorkAlign
    line_align: WorkAlign
    pinned: bool
    # Set while the administration keeps the work out of public view.
    hidden_reason: str | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def of(cls, work: Work) -> "WorkDraft":
        return cls(
            id=work.id,
            slug=work.slug,
            format=WorkFormat(work.format),
            status=WorkStatus(work.status),
            title=work.title,
            unnamed=work.unnamed,
            summary=work.summary,
            body=work.body,
            category_id=work.category_id,
            tags=[tag.name for tag in work.tags],
            feedback_wanted=cast(FeedbackWanted, work.feedback_wanted),
            edition=Edition(**work.edition),
            cover_url=covers.url(work.cover),
            voice=voice_of(work),
            frame=cast(WorkFrame, work.frame),
            align=cast(WorkAlign, work.align),
            line_align=cast(WorkAlign, work.line_align),
            pinned=work.pinned_at is not None,
            hidden_reason=work.hidden_reason,
            created_at=work.created_at,
            updated_at=work.updated_at,
        )


class HomeOut(In):
    latest: list[WorkCard]
    categories: list[CategoryOut]


class AuthorPage(In):
    alias: str
    slug: str
    appearance: dict[str, str]
    followers: int
    # Whether the signed-in viewer follows this author; always false for visitors.
    following: bool
    bio: str
    # The author's page elsewhere; empty if they gave none.
    social_url: str
    # How many people the author follows, and how many posts (without replies) they have.
    following_count: int
    post_count: int
    # Whether this is the viewer's own page.
    mine: bool
    # On the site in the last minutes; always false for those who keep it to themselves.
    online: bool
    # Rubrics of the author's public works, for filtering the works on the page.
    categories: list[CategoryOut]
    works: Page[AuthorWorkCard]
    # How many works by others the person shares on this page.
    repost_count: int
