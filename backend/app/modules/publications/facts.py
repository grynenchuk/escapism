"""What statistics need to know about a work, without handing out the row itself."""

import uuid
from dataclasses import dataclass
from datetime import datetime

from app.modules.publications.models import ChapterStatus, Work, WorkFormat, WorkStatus


@dataclass(frozen=True)
class WorkFacts:
    id: uuid.UUID
    author_id: uuid.UUID
    # The top rubric ("poetry", "prose", …) or None.
    rubric: str | None
    is_book: bool
    # None while it is a draft.
    published_at: datetime | None
    # The text readers can open: the work's own and, for a book, its published chapters.
    texts: tuple[str, ...]


def facts_of(work: Work, rubric: str | None) -> WorkFacts:
    chapters = tuple(
        chapter.body for chapter in work.chapters if chapter.status == ChapterStatus.PUBLISHED
    ) if work.format == WorkFormat.BOOK else ()  # fmt: skip
    return WorkFacts(
        id=work.id,
        author_id=work.author_id,
        rubric=rubric,
        is_book=work.format == WorkFormat.BOOK,
        published_at=work.published_at
        if work.status == WorkStatus.PUBLISHED and work.hidden_at is None
        else None,
        texts=(work.body, *chapters),
    )
