"""The addresses of everything a stranger may find. Each rule of visibility is its owner's."""

from datetime import datetime
from typing import Any

from sqlalchemy import Select, func, literal, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.modules.communities.models import Community, CommunityPrivacy
from app.modules.communities.visibility import public_community_ids
from app.modules.contests.models import Contest, ContestScope, ContestStatus
from app.modules.events.models import Event, EventPrivacy
from app.modules.events.visibility import open_to
from app.modules.publications.models import Category, Chapter, ChapterStatus, Work, WorkFormat
from app.modules.publications.visibility import public_work_filter
from app.modules.users.models import Profile, User, UserStatus

Row = tuple[str, datetime | None]

# Announcements, questions and other posts that are not literature: its pages stay out of search.
UNLISTED_RUBRIC = "general"

# Pages that are always there. They come first in the sitemap and carry no date of change.
SECTIONS = ("/", "/read", "/publish", "/contests", "/events", "/privacy", "/terms", "/delete-account")


def _public_works(*columns: Any) -> Select[Any]:
    return (
        select(*columns)
        .join(Profile, Profile.user_id == Work.author_id)
        .join(User, User.id == Work.author_id)
        .where(public_work_filter())
    )


def _addresses() -> list[Select[Any]]:
    active = select(User.id).where(User.status == UserStatus.ACTIVE)
    works = _public_works((literal("/works/") + Work.slug).label("path"), Work.updated_at.label("changed"))
    chapters = _public_works(
        func.concat("/works/", Work.slug, "/chapters/", Chapter.position).label("path"),
        Chapter.updated_at.label("changed"),
    ).where(
        Chapter.work_id == Work.id,
        Chapter.status == ChapterStatus.PUBLISHED,
        Work.format == WorkFormat.BOOK,
    )
    authors = _public_works(
        (literal("/authors/") + Profile.slug).label("path"), func.max(Work.updated_at).label("changed")
    ).group_by(Profile.slug)
    # A rubric is listed once it holds a public work, its own or one of its genres'.
    filed = aliased(Category)
    rubrics = (
        _public_works(
            (literal("/read/") + Category.slug).label("path"), func.max(Work.updated_at).label("changed")
        )
        .join(filed, filed.id == Work.category_id)
        .join(Category, (Category.id == filed.id) | (Category.id == filed.parent_id))
        .where(func.coalesce(Category.parent_id, Category.id) != UNLISTED_RUBRIC)
        .group_by(Category.slug)
    )
    contests = select(
        (literal("/contests/") + Contest.slug).label("path"), Contest.updated_at.label("changed")
    ).where(
        Contest.status != ContestStatus.DRAFT,
        Contest.curator_id.is_(None) | Contest.curator_id.in_(active),
        (Contest.scope != ContestScope.COMMUNITY) | Contest.community_id.in_(public_community_ids()),
    )
    events = select(
        (literal("/events/") + Event.slug).label("path"), Event.updated_at.label("changed")
    ).where(open_to(None), Event.privacy == EventPrivacy.PUBLIC)
    communities = select(
        (literal("/communities/") + Community.slug).label("path"), Community.updated_at.label("changed")
    ).where(Community.privacy == CommunityPrivacy.PUBLIC, Community.owner_id.in_(active))
    return [works, chapters, authors, rubrics, contests, events, communities]


class SeoRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def count(self) -> int:
        every = union_all(*_addresses()).subquery()
        return len(SECTIONS) + (await self.session.scalar(select(func.count()).select_from(every)) or 0)

    async def addresses(self, offset: int, limit: int) -> list[Row]:
        sections: list[Row] = [(path, None) for path in SECTIONS[offset : offset + limit]]
        every = union_all(*_addresses()).subquery()
        rows = await self.session.execute(
            select(every.c.path, every.c.changed)
            .order_by(every.c.path)
            .offset(max(0, offset - len(SECTIONS)))
            .limit(limit - len(sections))
        )
        return sections + [(path, changed) for path, changed in rows]
