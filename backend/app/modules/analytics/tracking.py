"""Writing the facts of `models.py`. Each write happens in the caller's transaction."""

import hashlib
import hmac
import re
import uuid
from dataclasses import dataclass
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.analytics.models import ActivityDay, WorkView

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
    if visitor.staff or visitor.user_id == author_id:
        return False
    if not visitor.agent or BOTS.search(visitor.agent):
        return False
    day = today()
    who = (
        f"user:{visitor.user_id}"
        if visitor.user_id
        else f"guest:{day.isoformat()}:{visitor.address}:{visitor.agent}"
    )
    digest = hmac.new(visitor.secret.encode(), who.encode(), hashlib.sha256).hexdigest()[:32]
    added = await session.execute(
        insert(WorkView)
        .values(work_id=work_id, day=day, visitor=digest, user_id=visitor.user_id)
        .on_conflict_do_nothing()
        .returning(WorkView.work_id)
    )
    return added.first() is not None
