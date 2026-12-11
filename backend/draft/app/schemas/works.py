from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.core.text import reading_minutes
from app.domain.enums import ChapterStatus, WorkFormat, WorkStatus
from app.models import Chapter, Direction, Work, WorkEvent
from app.schemas.common import Image, In, LabelOut, Out, PersonOut, Text


class DirectionOut(LabelOut):
    genres: list[LabelOut]
    works: int = 0


class TaxonomyOut(Out):
    directions: list[DirectionOut]
    tags: list[str]


class WorkCard(Out):
    id: UUID
    slug: str
    format: WorkFormat
    title: str
    title_generated: bool
    summary: str
    excerpt: str
    direction_id: str | None
    genre_id: str | None
    tags: list[str]
    cover: Image | None
    author: PersonOut
    published_at: datetime | None
    minutes: int
    likes: int
    comments: int

    @classmethod
    def fields(cls, work: Work, counts: tuple[int, int] = (0, 0)) -> dict:
        return {
            "id": work.id,
            "slug": work.slug,
            "format": work.format,
            "title": work.title,
            "title_generated": work.title_generated,
            "summary": work.summary,
            "excerpt": work.excerpt,
            "direction_id": work.direction_id,
            "genre_id": work.genre_id,
            "tags": [t.name for t in work.tags],
            "cover": Image.of(work.cover),
            "author": PersonOut.of(work.author),
            "published_at": work.published_at,
            "minutes": reading_minutes(work.word_count),
            "likes": counts[0],
            "comments": counts[1],
        }

    @classmethod
    def of(cls, work: Work, counts: tuple[int, int] = (0, 0)) -> "WorkCard":
        return cls(**cls.fields(work, counts))


class ChapterHead(Out):
    id: UUID
    position: int
    title: str
    word_count: int
    status: ChapterStatus


class ProgressOut(Out):
    chapter_position: int | None
    percent: int
    finished: bool
    updated_at: datetime


class ReaderState(Out):
    liked: bool
    bookmarked: bool
    following: bool
    progress: ProgressOut | None


class WorkOut(WorkCard):
    body: str
    chapters: list[ChapterHead]
    word_count: int
    view_count: int
    reader: ReaderState | None

    @classmethod
    def full(cls, work: Work, counts: tuple[int, int], reader: dict | None) -> "WorkOut":
        return cls(
            **cls.fields(work, counts),
            body=work.body,
            chapters=[
                ChapterHead.model_validate(c) for c in work.chapters if c.status == ChapterStatus.PUBLISHED
            ],
            word_count=work.word_count,
            view_count=work.view_count,
            reader=ReaderState.model_validate(reader, from_attributes=True) if reader else None,
        )


class ChapterOut(ChapterHead):
    body: str


class HomeOut(Out):
    featured: list[WorkCard]
    latest: list[WorkCard]
    popular: list[WorkCard]
    sheet: WorkOut | None  # a short text printed in full on the front page
    authors: int
    works: int


class HistoryItem(Out):
    work: WorkCard
    progress: ProgressOut


# Workspace


class WorkRow(Out):
    """A work in a workspace list."""

    id: UUID
    slug: str
    format: WorkFormat
    title: str
    status: WorkStatus
    direction_id: str | None
    author: PersonOut
    word_count: int
    view_count: int
    created_at: datetime
    updated_at: datetime
    submitted_at: datetime | None
    scheduled_for: datetime | None
    published_at: datetime | None
    featured: bool
    chapters_count: int | None = None

    @classmethod
    def fields(cls, work: Work) -> dict:
        names = (
            "id slug format title status direction_id word_count view_count created_at updated_at "
            "submitted_at scheduled_for published_at"
        )
        return {n: getattr(work, n) for n in names.split()} | {
            "author": PersonOut.of(work.author),
            "featured": work.featured_at is not None,
        }

    @classmethod
    def of(cls, work: Work) -> "WorkRow":
        return cls(**cls.fields(work))


class WorkEventOut(Out):
    id: UUID
    actor: str
    from_status: WorkStatus | None
    to_status: WorkStatus
    message: str
    created_at: datetime

    @classmethod
    def of(cls, event: WorkEvent) -> "WorkEventOut":
        return cls(
            id=event.id,
            actor=event.actor.alias if event.actor else "Система",
            from_status=event.from_status,
            to_status=event.to_status,
            message=event.message,
            created_at=event.created_at,
        )


class WorkDraft(WorkRow):
    """Everything the editor needs, including what this user may do next."""

    summary: str
    body: str
    genre_id: str | None
    tags: list[str]
    cover: Image | None
    chapters: list[ChapterHead]
    history: list[WorkEventOut]
    can_edit: bool
    can_edit_chapters: bool
    can_delete: bool
    can_feature: bool
    transitions: list[WorkStatus]


class WorkCreateIn(In):
    format: WorkFormat
    title: Text(180, 1)


class WorkPatchIn(In):
    title: Text(180, 1) | None = None
    summary: Text(800) | None = None
    body: str | None = Field(None, max_length=200_000)
    direction_id: str | None = None
    genre_id: str | None = None
    tags: list[str] | None = Field(None, max_length=20)
    cover_id: UUID | None = None


class TransitionIn(In):
    to: WorkStatus
    message: Text(5000) = ""
    scheduled_for: datetime | None = None
    rights_confirmed: bool = False


class BulkIn(In):
    ids: list[UUID] = Field(min_length=1, max_length=100)
    to: Literal[WorkStatus.PUBLISHED, WorkStatus.APPROVED, WorkStatus.ARCHIVED, WorkStatus.IN_REVIEW]


class BulkResult(Out):
    id: UUID
    ok: bool
    error: str | None


class ChapterCreateIn(In):
    title: Text(180) = ""


class ChapterPatchIn(In):
    title: Text(180) | None = None
    body: str | None = Field(None, max_length=4_000_000)
    status: ChapterStatus | None = None


class OrderIn(In):
    ids: list[UUID]


def direction_out(direction: Direction, works: int) -> DirectionOut:
    return DirectionOut(
        id=direction.id,
        label=direction.label,
        genres=[LabelOut.model_validate(g) for g in direction.genres],
        works=works,
    )


def chapter_out(chapter: Chapter) -> ChapterOut:
    return ChapterOut.model_validate(chapter)
