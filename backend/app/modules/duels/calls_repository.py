import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.duels.models import DuelCall
from app.modules.users.models import Profile, User, UserStatus


class CallRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def waiting(self, now: datetime, limit: int) -> Sequence[DuelCall]:
        """Open ones by people whose pages are open to others, newest first."""
        query = (
            select(DuelCall)
            .join(User, User.id == DuelCall.author_id)
            .join(Profile, Profile.user_id == DuelCall.author_id)
            .where(DuelCall.expires_at > now, User.status == UserStatus.ACTIVE, Profile.is_public.is_(True))
            .order_by(DuelCall.created_at.desc(), DuelCall.id)
            .limit(limit)
        )
        return (await self.session.scalars(query)).all()

    async def count_of(self, author_id: uuid.UUID, now: datetime) -> int:
        query = (
            select(func.count())
            .select_from(DuelCall)
            .where(DuelCall.author_id == author_id, DuelCall.expires_at > now)
        )
        return await self.session.scalar(query) or 0

    async def locked(self, call_id: uuid.UUID) -> DuelCall | None:
        """Two people who answer at once wait for each other here: the second finds nothing."""
        found: DuelCall | None = await self.session.scalar(
            select(DuelCall).where(DuelCall.id == call_id).with_for_update()
        )
        return found

    def add(self, call: DuelCall) -> None:
        self.session.add(call)

    async def remove(self, call: DuelCall) -> None:
        await self.session.delete(call)
