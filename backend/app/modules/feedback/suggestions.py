"""Suggestions: anyone signed in may send one; the administration answers."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.modules.audit import service as audit
from app.modules.feedback.models import Suggestion, SuggestionCategory, SuggestionStatus
from app.modules.feedback.schemas import (
    AdminSuggestion,
    SuggestionAnswer,
    SuggestionFilter,
    SuggestionIn,
    SuggestionOut,
)
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify, settle_request
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

OPEN = (SuggestionStatus.NEW, SuggestionStatus.REVIEWING)
NEW_PER_PERSON = 10
OUTCOMES = {
    SuggestionStatus.NEW: "чекає на розгляд",
    SuggestionStatus.REVIEWING: "розглядаємо",
    SuggestionStatus.ACCEPTED: "прийнято",
    SuggestionStatus.DECLINED: "відхилено",
    SuggestionStatus.DONE: "зроблено",
}


def _group(suggestion_id: uuid.UUID) -> str:
    return f"request:suggestion:{suggestion_id}"


async def send(session: AsyncSession, user: User, body: SuggestionIn) -> SuggestionOut:
    open_ones = select(Suggestion.id).where(Suggestion.author_id == user.id, Suggestion.status.in_(OPEN))
    if await session.scalar(open_ones.where(Suggestion.body == body.body).limit(1)):
        raise Conflict("Таку пропозицію ти вже надсилаєш: вона чекає на відповідь.", "duplicate")
    waiting = open_ones.where(Suggestion.status == SuggestionStatus.NEW).subquery()
    if (await session.scalar(select(func.count()).select_from(waiting)) or 0) >= NEW_PER_PERSON:
        raise Conflict("Забагато пропозицій чекають на розгляд. Дочекайся відповіді.", "too_many_open")

    row = Suggestion(
        id=uuid.uuid4(),
        author_id=user.id,
        category=body.category,
        topic=body.topic,
        body=body.body,
        status=SuggestionStatus.NEW,
    )
    session.add(row)
    await session.flush()
    await notify(
        session,
        await users.ids_with(session, Permission.SUGGESTION_REVIEW),
        user.id,
        NotificationKind.REQUEST_NEW,
        group=_group(row.id),
        subject=f"пропозиція: {body.topic}",
        note=body.body,
        link="/admin/suggestions",
    )
    await session.commit()
    await session.refresh(row, ["created_at"])
    return SuggestionOut.of(row)


async def mine(session: AsyncSession, user: User, limit: int, offset: int) -> tuple[list[SuggestionOut], int]:
    query = select(Suggestion).where(Suggestion.author_id == user.id)
    total = await session.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = await session.scalars(
        query.order_by(Suggestion.created_at.desc(), Suggestion.id).limit(limit).offset(offset)
    )
    return [SuggestionOut.of(row) for row in rows], total


async def waiting(session: AsyncSession, actor: User) -> int:
    if Permission.SUGGESTION_REVIEW not in permissions_of(actor):
        return 0
    query = select(func.count(Suggestion.id)).where(Suggestion.status == SuggestionStatus.NEW)
    return await session.scalar(query) or 0


async def queue(
    session: AsyncSession,
    actor: User,
    *,
    status: SuggestionFilter,
    category: SuggestionCategory | None,
    limit: int,
    offset: int,
) -> tuple[list[AdminSuggestion], int]:
    require(permissions_of(actor), Permission.SUGGESTION_REVIEW)
    query = select(Suggestion)
    if status == "open":
        query = query.where(Suggestion.status.in_(OPEN))
    elif status != "all":
        query = query.where(Suggestion.status == status)
    if category:
        query = query.where(Suggestion.category == category)
    total = await session.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = await session.scalars(
        query.order_by(Suggestion.created_at.desc(), Suggestion.id).limit(limit).offset(offset)
    )
    return [AdminSuggestion.of(row) for row in rows], total


async def answer(
    session: AsyncSession, actor: User, suggestion_id: uuid.UUID, body: SuggestionAnswer
) -> None:
    require(permissions_of(actor), Permission.SUGGESTION_REVIEW)
    query = select(Suggestion).where(Suggestion.id == suggestion_id).with_for_update(of=Suggestion)
    row: Suggestion | None = (await session.scalars(query)).one_or_none()
    if row is None:
        raise NotFound("Пропозицію не знайдено.")
    if row.status == body.status and row.reply == body.reply:
        return
    row.status, row.reply = body.status, body.reply
    row.replied_by, row.replied_at = actor.id, datetime.now(UTC)
    audit.record(session, actor, "suggestion.answer", "suggestion", row.id, row.topic, status=row.status)
    if row.status != SuggestionStatus.NEW:
        await settle_request(session, _group(row.id))
        await notify(
            session,
            [row.author_id],
            None,
            NotificationKind.SUGGESTION_ANSWERED,
            group=f"suggestion:{row.id}",
            subject=f"{OUTCOMES[body.status]}: {row.topic}",
            note=body.reply,
            link="/suggest",
        )
    await session.commit()
