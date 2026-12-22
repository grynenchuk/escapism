"""Writing the facts of `models.py`. Each write happens in the caller's transaction."""

import hashlib
import hmac
import re
import uuid
from dataclasses import dataclass
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import func, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.analytics.models import ActivityDay, PageVisit, WorkView

# The same day boundary as the honours statistics.
KYIV = ZoneInfo("Europe/Kyiv")
# Programs that announce themselves. One that pretends to be a browser cannot be told apart here.
BOTS = re.compile(
    r"bot\b|bot/|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python|httpx",
    re.IGNORECASE,
)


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
    await session.execute(insert(ActivityDay).values(user_id=user_id, day=today()).on_conflict_do_nothing())


async def record_view(
    session: AsyncSession, work_id: uuid.UUID, author_id: uuid.UUID, visitor: Visitor
) -> bool:
    """True if this is a view to count: a person's first of this work today."""
    if visitor.user_id == author_id or not _counted(visitor):
        return False
    day = today()
    added = await session.execute(
        insert(WorkView)
        .values(work_id=work_id, day=day, visitor=_digest(visitor, day), user_id=visitor.user_id)
        .on_conflict_do_nothing()
        .returning(WorkView.work_id)
    )
    return added.first() is not None


def _counted(visitor: Visitor) -> bool:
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
    if not _counted(visitor):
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
    """Adds to today's view of this reader. Without a counted view there is nothing to add to."""
    day = today()
    await session.execute(
        update(WorkView)
        .where(
            WorkView.work_id == work_id,
            WorkView.day == day,
            WorkView.visitor == _digest(visitor, day),
        )
        .values(
            depth=func.greatest(WorkView.depth, depth),
            seconds=func.least(WorkView.seconds + seconds, 86400),
        )
    )
