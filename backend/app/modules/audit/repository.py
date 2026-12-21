"""Every query about the audit log. Entries are only ever added and read."""

import uuid
from collections.abc import Sequence
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit.models import AuditEntry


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

    async def search(
        self, action: str | None, target_id: str | None, limit: int, offset: int
    ) -> tuple[Sequence[AuditEntry], int]:
        query = select(AuditEntry)
        if action:
            query = query.where(AuditEntry.action == action)
        if target_id:
            query = query.where(AuditEntry.target_id == target_id)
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
