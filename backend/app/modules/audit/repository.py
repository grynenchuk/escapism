from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit.models import AuditEntry


class AuditRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    def add(self, entry: AuditEntry) -> None:
        self.session.add(entry)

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
