"""Writing the facts of `models.py`. Each write happens in the caller's transaction."""

import hashlib
import hmac
import re
import uuid
from dataclasses import dataclass
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.achievements.signals import touched
from app.modules.analytics.models import ActivityDay, PageVisit, WorkView
from app.modules.publications.models import Work

# The same day boundary as the honours statistics.
KYIV = ZoneInfo("Europe/Kyiv")
# Programs that announce themselves. One that pretends to be a browser cannot be told apart here.
BOTS = re.compile(
    r"bot\b|bot/|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python|httpx",
    re.IGNORECASE,
)

# A work is finished when its end was reached and it was on screen long enough to be read, not scrolled:
# nobody reads more words a second than this.
FINISHED_DEPTH = 90
FASTEST_WORDS_A_SECOND = 8


def today() -> date:
    return datetime.now(KYIV).date()


@dataclass(frozen=True)
class Visitor:
    secret: str
    address: str
    agent: str
    user_id: uuid.UUID | None = None
    # Moderators and above: their reading is work, not an audience.
    staff: bool = False


async def mark_active(session: AsyncSession, user_id: uuid.UUID) -> None:
    added = await session.execute(
        insert(ActivityDay)
        .values(user_id=user_id, day=today())
        .on_conflict_do_nothing()
        .returning(ActivityDay.user_id)
    )
    # The first visit of a day also brings up to date what changes without its owner: views, members, years.
    if added.first() is not None:
        await touched(session, user_id)


async def record_view(
    session: AsyncSession, work_id: uuid.UUID, author_id: uuid.UUID, visitor: Visitor, *, opened: bool
) -> bool:
    """True if this is a view to count: a person's first of this work today, whether they saw its card or
    opened it. Opening a work whose card was seen today turns that view into a reading."""
    if visitor.user_id == author_id or not counted(visitor):
        return False
    day = today()
    if await _add_view(session, work_id, visitor, day, opened):
        return True
    if opened:
        await session.execute(
            update(WorkView)
            .where(
                WorkView.work_id == work_id,
                WorkView.day == day,
                WorkView.visitor == _digest(visitor, day),
                WorkView.opened.is_(False),
            )
            .values(opened=True)
        )
    return False


async def record_implied_view(session: AsyncSession, work_id: uuid.UUID, visitor: Visitor) -> bool:
    """Whoever marks a work has seen it, the staff and its author too. True if nothing said so before."""
    known = await session.scalar(
        select(WorkView.work_id)
        .where(WorkView.user_id == visitor.user_id, WorkView.work_id == work_id)
        .limit(1)
    )
    return known is None and await _add_view(session, work_id, visitor, today(), opened=False)


async def _add_view(
    session: AsyncSession, work_id: uuid.UUID, visitor: Visitor, day: date, opened: bool
) -> bool:
    added = await session.execute(
        insert(WorkView)
        .values(
            work_id=work_id,
            day=day,
            visitor=_digest(visitor, day),
            user_id=visitor.user_id,
            opened=opened,
        )
        .on_conflict_do_nothing()
        .returning(WorkView.work_id)
    )
    return added.first() is not None


def counted(visitor: Visitor) -> bool:
    return not visitor.staff and bool(visitor.agent) and not BOTS.search(visitor.agent)


def _digest(visitor: Visitor, day: date) -> str:
    who = (
        f"user:{visitor.user_id}"
        if visitor.user_id
        else f"guest:{day.isoformat()}:{visitor.address}:{visitor.agent}"
    )
    return hmac.new(visitor.secret.encode(), who.encode(), hashlib.sha256).hexdigest()[:32]


async def record_visit(
    session: AsyncSession,
    visitor: Visitor,
    *,
    section: str,
    hour: int,
    source: str,
    device: str,
    browser: str,
) -> None:
    if not counted(visitor):
        return
    day = today()
    await session.execute(
        insert(PageVisit)
        .values(
            day=day,
            visitor=_digest(visitor, day),
            section=section,
            user_id=visitor.user_id,
            hour=hour,
            source=source,
            device=device,
            browser=browser,
        )
        .on_conflict_do_nothing()
    )


async def record_reading(
    session: AsyncSession, work_id: uuid.UUID, visitor: Visitor, depth: int, seconds: int
) -> None:
    """Adds to today's view of this reader. Without a counted opening there is nothing to add to."""
    day = today()
    await session.execute(
        update(WorkView)
        .where(
            WorkView.work_id == work_id,
            WorkView.day == day,
            WorkView.visitor == _digest(visitor, day),
            WorkView.opened,
        )
        .values(
            depth=func.greatest(WorkView.depth, depth),
            seconds=func.least(WorkView.seconds + seconds, 86400),
        )
    )


async def finished_works(session: AsyncSession, user_id: uuid.UUID) -> int:
    """Works of others this person read to the end, over one day or several."""
    finished = (
        select(WorkView.work_id)
        .join(Work, Work.id == WorkView.work_id)
        .where(WorkView.user_id == user_id, Work.author_id != user_id)
        .group_by(WorkView.work_id, Work.word_count)
        .having(
            func.max(WorkView.depth) >= FINISHED_DEPTH,
            func.sum(WorkView.seconds) * FASTEST_WORDS_A_SECOND >= Work.word_count,
        )
        .subquery()
    )
    return await session.scalar(select(func.count()).select_from(finished)) or 0
