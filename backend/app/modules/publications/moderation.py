"""What the administration does to a published work: takes it out of public view, brings it back, files it
under another rubric. The author's text is never changed.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Invalid, NotFound
from app.modules.audit import service as audit
from app.modules.publications.models import Work
from app.modules.publications.repository import PublicationRepository
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require


async def _work(session: AsyncSession, actor: User, work_id: uuid.UUID) -> Work:
    require(permissions_of(actor), Permission.WORK_EDIT_ANY)
    work = await PublicationRepository(session).for_moderation(work_id)
    if work is None:
        raise NotFound("Твір не знайдено.")
    return work


async def _recount(session: AsyncSession, work_id: uuid.UUID) -> None:
    # Imported here: the honours read works, so they import this module's neighbours.
    from app.modules.achievements import service as honours

    await honours.work_changed(session, work_id)


async def _tell_author(session: AsyncSession, work: Work, reason: str | None) -> None:
    hidden = reason is not None
    await notify(
        session,
        [work.author_id],
        None,
        NotificationKind.MODERATION if hidden else NotificationKind.MODERATION_LIFTED,
        group=f"moderation:work:{work.id}",
        subject=f"твір «{work.title}» приховано" if hidden else f"твір «{work.title}» знову видно",
        note=reason or "",
        link=f"/author/works/{work.id}",
    )


async def hide(session: AsyncSession, actor: User, work_id: uuid.UUID, reason: str) -> None:
    work = await _work(session, actor, work_id)
    if work.hidden_at is not None:
        raise Conflict("Твір уже приховано.", "already_hidden")
    work.hidden_at, work.hidden_reason, work.hidden_by = datetime.now(UTC), reason, actor.id
    audit.record(session, actor, "work.hide", "work", work.id, work.title, reason=reason, status=work.status)
    await _tell_author(session, work, reason)
    await _recount(session, work.id)
    await session.commit()


async def restore(session: AsyncSession, actor: User, work_id: uuid.UUID) -> None:
    work = await _work(session, actor, work_id)
    if work.hidden_at is None:
        raise Conflict("Твір не приховано.", "not_hidden")
    reason = work.hidden_reason
    work.hidden_at, work.hidden_reason, work.hidden_by = None, None, None
    audit.record(session, actor, "work.restore", "work", work.id, work.title, was_hidden_for=reason)
    await _tell_author(session, work, None)
    await _recount(session, work.id)
    await session.commit()


async def set_category(session: AsyncSession, actor: User, work_id: uuid.UUID, category_id: str) -> None:
    work = await _work(session, actor, work_id)
    if category_id and await PublicationRepository(session).category(category_id) is None:
        raise Invalid("Обраної рубрики не існує.", "category_not_found")
    before = work.category_id
    if before == (category_id or None):
        return
    work.category_id = category_id or None
    change = {"from": before, "to": work.category_id}
    audit.record(session, actor, "work.category", "work", work.id, work.title, **change)
    await _recount(session, work.id)
    await session.commit()
