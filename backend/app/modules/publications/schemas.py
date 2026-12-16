"""Validated request and response shapes for the public catalogue."""

import uuid
from datetime import datetime

from pydantic import Field

from app.api.schemas import In, Page
from app.modules.publications.models import Category, Chapter, Work, WorkFormat, WorkStatus
from app.modules.users.appearance import public_appearance
from app.modules.users.models import Profile


class AuthorOut(In):
    alias: str
    slug: str
    # The cosmetics others see next to the name: badge, frame, icon, cover, effect.
    appearance: dict[str, str]

    @classmethod
    def of(cls, profile: Profile) -> "AuthorOut":
        return cls(alias=profile.alias, slug=profile.slug, appearance=public_appearance(profile.appearance))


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
    category: CategoryOut | None
    tags: list[str]
    author: AuthorOut
    published_at: datetime
    word_count: int
    minutes: int

    @classmethod
    def of(cls, work: Work, category_count: int = 0) -> "WorkCard":
        return cls(
            id=work.id,
            slug=work.slug,
            format=WorkFormat(work.format),
            title=work.title,
            summary=work.summary,
            excerpt=work.excerpt,
            category=(CategoryOut.of(work.category, category_count) if work.category is not None else None),
            tags=[tag.name for tag in work.tags],
            author=AuthorOut.of(work.author),
            published_at=work.published_at,
            word_count=work.word_count,
            minutes=max(1, (work.word_count + 179) // 180),
        )


class ChapterHead(In):
    id: uuid.UUID
    position: int
    title: str
    word_count: int


class WorkPage(WorkCard):
    body: str
    chapters: list[ChapterHead]
    view_count: int

    @classmethod
    def from_work(cls, work: Work) -> "WorkPage":
        return cls(
            **WorkCard.of(work).model_dump(),
            body=work.body,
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
            view_count=work.view_count,
        )


class ChapterPage(In):
    id: uuid.UUID
    work_slug: str
    position: int
    title: str
    body: str
    word_count: int

    @classmethod
    def of(cls, chapter: Chapter) -> "ChapterPage":
        return cls(
            id=chapter.id,
            work_slug=chapter.work.slug,
            position=chapter.position,
            title=chapter.title,
            body=chapter.body,
            word_count=chapter.word_count,
        )


class WorkCreate(In):
    format: WorkFormat
    title: str = Field(min_length=1, max_length=180)


class WorkUpdate(In):
    title: str | None = Field(None, min_length=1, max_length=180)
    summary: str | None = Field(None, max_length=800)
    body: str | None = Field(None, max_length=200_000)
    category_id: str | None = Field(None, max_length=90)


class WorkDraft(In):
    id: uuid.UUID
    slug: str
    format: WorkFormat
    status: WorkStatus
    title: str
    summary: str
    body: str
    category_id: str | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def of(cls, work: Work) -> "WorkDraft":
        return cls.model_validate(work, from_attributes=True)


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
    # How many people the author follows, and how many posts (without replies) they have.
    following_count: int
    post_count: int
    # Whether this is the viewer's own page.
    mine: bool
    # Rubrics of the author's public works, for filtering the works on the page.
    categories: list[CategoryOut]
    works: Page[WorkCard]
