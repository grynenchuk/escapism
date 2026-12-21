"""Every query about the audit log. Entries are only ever added and read."""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit.models import AuditEntry


@dataclass(frozen=True)
class Search:
    """What to look for in the journal; everything left empty matches."""

    q: str = ""
    action: str | None = None
    target_type: str | None = None
    target_id: str | None = None
    actor_id: uuid.UUID | None = None
    since: datetime | None = None
    before: datetime | None = None


class AuditRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    def add(
        self,
        *,
        actor_id: uuid.UUID | None,
        actor_label: str,
        action: str,
        target_type: str,
        target_id: str,
        target_label: str,
        details: dict[str, Any],
    ) -> None:
        self.session.add(
            AuditEntry(
                actor_id=actor_id,
                actor_label=actor_label,
                action=action,
                target_type=target_type,
                target_id=target_id,
                target_label=target_label,
                details=details,
            )
        )

    async def search(self, wanted: Search, limit: int, offset: int) -> tuple[Sequence[AuditEntry], int]:
        query = select(AuditEntry)
        if wanted.action:
            query = query.where(AuditEntry.action == wanted.action)
        if wanted.target_id:
            query = query.where(AuditEntry.target_id == wanted.target_id)
        if wanted.target_type:
            query = query.where(AuditEntry.target_type == wanted.target_type)
        if wanted.actor_id:
            query = query.where(AuditEntry.actor_id == wanted.actor_id)
        if wanted.q:
            query = query.where(
                or_(
                    AuditEntry.actor_label.icontains(wanted.q, autoescape=True),
                    AuditEntry.target_label.icontains(wanted.q, autoescape=True),
                )
            )
        if wanted.since:
            query = query.where(AuditEntry.created_at >= wanted.since)
        if wanted.before:
            query = query.where(AuditEntry.created_at < wanted.before)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery())) or 0
        found = await self.session.scalars(
            query.order_by(AuditEntry.created_at.desc(), AuditEntry.id.desc()).limit(limit).offset(offset)
        )
        return found.all(), total

    async def of_target(
        self, target_type: str, target_id: str, limit: int, offset: int
    ) -> tuple[Sequence[AuditEntry], int]:
        query = select(AuditEntry).where(
            AuditEntry.target_type == target_type, AuditEntry.target_id == target_id
        )
        total = await self.session.scalar(select(func.count()).select_from(query.subquery())) or 0
        found = await self.session.scalars(
            query.order_by(AuditEntry.created_at.desc(), AuditEntry.id.desc()).limit(limit).offset(offset)
        )
        return found.all(), total
