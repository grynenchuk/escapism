"""The audit log. Services record what they change in the same transaction as the change."""

import uuid
from collections.abc import Sequence
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit.models import AuditEntry
from app.modules.audit.repository import AuditRepository
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require


def label(user: User) -> str:
    return f"{user.profile.alias} <{user.email}>"[:320]


def record(
    session: AsyncSession,
    actor: User | None,
    action: str,
    target_type: str,
    target_id: uuid.UUID | str,
    target_label: str = "",
    **details: Any,
) -> None:
    AuditRepository(session).add(
        actor_id=actor.id if actor else None,
        actor_label=label(actor) if actor else "Система",
        action=action,
        target_type=target_type,
        target_id=str(target_id),
        target_label=target_label[:200],
        details=details,
    )


async def entries(
    session: AsyncSession,
    actor: User,
    action: str | None,
    target_id: str | None,
    limit: int,
    offset: int,
) -> tuple[Sequence[AuditEntry], int]:
    require(permissions_of(actor), Permission.AUDIT_VIEW)
    return await AuditRepository(session).search(action, target_id, limit, offset)


async def history(
    session: AsyncSession, target_type: str, target_id: uuid.UUID, limit: int, offset: int
) -> tuple[Sequence[AuditEntry], int]:
    """What was done to one thing. The caller decides who may read it, and must not pass on the actor's
    email address, which the label carries."""
    return await AuditRepository(session).of_target(target_type, str(target_id), limit, offset)
