"""Every query and every new or changed title."""

import uuid

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.titles.models import Title, UserTitle
from app.modules.users.models import Profile


class TitleRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def titles(self) -> list[Title]:
        rows = await self.session.scalars(
            select(Title).order_by(Title.priority, Title.name).execution_options(populate_existing=True)
        )
        return list(rows)

    async def title(self, title_id: uuid.UUID) -> Title | None:
        return await self.session.get(Title, title_id)

    async def by_code(self, code: str) -> Title | None:
        rows = await self.session.scalars(select(Title).where(Title.code == code))
        return rows.first()

    async def add(self, row: Title | UserTitle) -> None:
        self.session.add(row)
        await self.session.flush()

    async def of_user(self, user_id: uuid.UUID) -> list[UserTitle]:
        """Every grant ever made to this person, revoked ones included."""
        rows = await self.session.scalars(
            select(UserTitle)
            .where(UserTitle.user_id == user_id)
            .order_by(UserTitle.granted_at.desc(), UserTitle.id)
            .execution_options(populate_existing=True)
        )
        return list(rows)

    async def grant_row(self, grant_id: uuid.UUID) -> UserTitle | None:
        rows = await self.session.scalars(
            select(UserTitle).where(UserTitle.id == grant_id).with_for_update(of=UserTitle)
        )
        return rows.first()

    async def clear_primary(self, user_id: uuid.UUID) -> None:
        await self.session.execute(
            update(UserTitle)
            .where(UserTitle.user_id == user_id, UserTitle.is_primary)
            .values(is_primary=False)
        )

    async def holders(self, limit: int, offset: int) -> tuple[list[tuple[UserTitle, Profile]], int]:
        total = await self.session.scalar(select(func.count()).select_from(UserTitle))
        rows = await self.session.execute(
            select(UserTitle, Profile)
            .join(Profile, Profile.user_id == UserTitle.user_id)
            .order_by(UserTitle.granted_at.desc(), UserTitle.id)
            .limit(limit)
            .offset(offset)
        )
        return [(grant, profile) for grant, profile in rows], total or 0
