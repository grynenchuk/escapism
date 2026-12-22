"""The "Підтримати" page. Text only: the site takes no payments."""

from datetime import UTC, datetime

from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit import service as audit
from app.modules.feedback.models import SupportMethod, SupportPage
from app.modules.feedback.schemas import SupportIn, SupportMethodOut, SupportOut
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

TITLE = "Підтримати Escapism"


async def _read(session: AsyncSession, *, everything: bool) -> SupportOut:
    page = await session.get(SupportPage, 1)
    query = select(SupportMethod).order_by(SupportMethod.position)
    if not everything:
        query = query.where(SupportMethod.hidden.is_(False))
    methods = [
        SupportMethodOut.model_validate(row, from_attributes=True) for row in await session.scalars(query)
    ]
    return SupportOut(
        title=page.title if page else TITLE,
        body=page.body if page else "",
        methods=methods,
        updated_at=page.updated_at if page else None,
    )


async def public(session: AsyncSession) -> SupportOut:
    return await _read(session, everything=False)


async def editable(session: AsyncSession, actor: User) -> SupportOut:
    require(permissions_of(actor), Permission.SUPPORT_MANAGE)
    return await _read(session, everything=True)


async def save(session: AsyncSession, actor: User, body: SupportIn) -> SupportOut:
    """The whole page at once: the list is replaced in the order given."""
    require(permissions_of(actor), Permission.SUPPORT_MANAGE)
    # Two saves at once would leave both lists.
    await session.execute(text("select pg_advisory_xact_lock(hashtext('support_page'))"))
    page = await session.get(SupportPage, 1)
    if page is None:
        page = SupportPage(id=1, title=body.title)
        session.add(page)
    page.title, page.body, page.updated_at = body.title, body.body, datetime.now(UTC)
    await session.execute(delete(SupportMethod))
    session.add_all(
        SupportMethod(position=at, **method.model_dump()) for at, method in enumerate(body.methods)
    )
    audit.record(session, actor, "support.update", "support", "1", body.title, methods=len(body.methods))
    await session.commit()
    return await _read(session, everything=True)
