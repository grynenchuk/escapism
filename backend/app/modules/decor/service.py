"""Seasonal decorations: everyone sees them, administrators turn them on and off."""

from datetime import UTC, datetime

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit import service as audit
from app.modules.decor.models import SiteDecor
from app.modules.decor.schemas import OFF, Decor
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require


async def public(session: AsyncSession) -> Decor:
    row = await session.get(SiteDecor, 1)
    saved = row.effects if row else {}
    # Effects and settings added since the last save are as in OFF; removed effects are passed over.
    return Decor.model_validate({name: {**off, **saved.get(name, {})} for name, off in OFF.items()})


async def save(session: AsyncSession, actor: User, body: Decor) -> Decor:
    require(permissions_of(actor), Permission.DECOR_MANAGE)
    # Two first saves at once would both try to make the row.
    await session.execute(text("select pg_advisory_xact_lock(hashtext('site_decor'))"))
    row = await session.get(SiteDecor, 1)
    if row is None:
        row = SiteDecor(id=1)
        session.add(row)
    row.effects = body.model_dump()
    row.updated_at = datetime.now(UTC)
    shown = [name for name, effect in row.effects.items() if effect["on"]]
    audit.record(session, actor, "decor.update", "decor", "1", ", ".join(shown))
    await session.commit()
    return body
