"""Warnings and points for breaking the rules, and the silence they lead to: reading stays open, writing
in public and in chats does not. Private messages are left alone."""

import uuid
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, NotFound
from app.modules.audit import service as audit
from app.modules.discipline import rules
from app.modules.discipline.models import Violation
from app.modules.discipline.schemas import StandingOut, ViolationIn, ViolationOut
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

KYIV = ZoneInfo("Europe/Kyiv")


async def _all(session: AsyncSession, user_id: uuid.UUID) -> list[Violation]:
    query = select(Violation).where(Violation.user_id == user_id).order_by(Violation.created_at.desc())
    return list(await session.scalars(query))


def _standing(found: list[Violation]) -> tuple[int, datetime | None]:
    counted = [(row.created_at, row.points) for row in found if row.revoked_at is None]
    now = datetime.now(UTC)
    until = rules.silent_until(counted)
    return rules.points_at(counted, now), until if until and until > now else None


def _when(moment: datetime) -> str:
    return moment.astimezone(KYIV).strftime("%d.%m.%Y %H:%M")


async def ensure_may_write(session: AsyncSession, user: User) -> None:
    """Every way of writing starts here."""
    _, until = _standing(await _all(session, user.id))
    if until:
        raise Forbidden(f"Через порушення правил писати можна буде після {_when(until)}.", "silenced")


async def standing(session: AsyncSession, actor: User, user_id: uuid.UUID) -> StandingOut:
    require(permissions_of(actor), Permission.COMMENT_MODERATE)
    found = await _all(session, user_id)
    points, until = _standing(found)
    return StandingOut(
        points=points,
        silent_until=until,
        violations=[ViolationOut.model_validate(row, from_attributes=True) for row in found],
    )


async def add(session: AsyncSession, actor: User, user_id: uuid.UUID, body: ViolationIn) -> StandingOut:
    require(permissions_of(actor), Permission.COMMENT_MODERATE)
    user = await users.moderated(session, actor, user_id)
    row = Violation(
        user_id=user.id,
        points=body.points,
        reason=body.reason,
        issued_by=actor.id,
        created_at=datetime.now(UTC),
    )
    session.add(row)
    await session.flush()
    points, until = _standing(await _all(session, user.id))
    audit.record(
        session,
        actor,
        "user.violation",
        "user",
        user.id,
        user.profile.alias,
        reason=body.reason,
        points=body.points,
    )
    told = f"порушення правил, балів: {body.points} (разом {points})" if body.points else "попередження"
    if until:
        told += f". Писати не можна до {_when(until)}"
    await notify(
        session,
        [user.id],
        None,
        NotificationKind.MODERATION,
        group=f"violation:{row.id}",
        subject=told,
        note=body.reason,
        link="/rules#violations",
    )
    await session.commit()
    return await standing(session, actor, user.id)


async def revoke(
    session: AsyncSession, actor: User, user_id: uuid.UUID, violation_id: uuid.UUID
) -> StandingOut:
    require(permissions_of(actor), Permission.COMMENT_MODERATE)
    user = await users.moderated(session, actor, user_id)
    row = await session.get(Violation, violation_id)
    if row is None or row.user_id != user.id:
        raise NotFound("Порушення не знайдено.")
    if row.revoked_at is not None:
        raise Conflict("Це порушення вже знято.", "already_revoked")
    row.revoked_at = datetime.now(UTC)
    audit.record(
        session, actor, "user.violation_revoke", "user", user.id, user.profile.alias, points=row.points
    )
    await notify(
        session,
        [user.id],
        None,
        NotificationKind.MODERATION_LIFTED,
        group=f"violation:{row.id}",
        subject="порушення знято",
        note=row.reason,
        link="/rules#violations",
    )
    await session.commit()
    return await standing(session, actor, user.id)
