import uuid
from collections.abc import Sequence
from typing import Any

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload
from sqlalchemy.sql import ColumnElement, Select

from app.modules.users.models import Profile, User, UserRole


def _with_everything(query: Select[tuple[User]]) -> Select[tuple[User]]:
    return query.options(joinedload(User.profile), selectinload(User.role_rows))


class UserRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    def add(self, user: User) -> None:
        self.session.add(user)

    async def get(self, user_id: uuid.UUID, lock: bool = False) -> User | None:
        query = _with_everything(select(User).where(User.id == user_id))
        if lock:
            query = query.with_for_update(of=User)
        found: User | None = await self.session.scalar(query)
        return found

    async def by_email(self, email: str) -> User | None:
        query = select(User).where(func.lower(User.email) == email.strip().lower())
        found: User | None = await self.session.scalar(_with_everything(query))
        return found

    async def by_google_sub(self, sub: str) -> User | None:
        found: User | None = await self.session.scalar(
            _with_everything(select(User).where(User.google_sub == sub))
        )
        return found

    async def slug_taken(self, slug: str, except_user: uuid.UUID | None = None) -> bool:
        query = select(Profile.user_id).where(Profile.slug == slug)
        if except_user:
            query = query.where(Profile.user_id != except_user)
        return await self.session.scalar(query) is not None

    async def count_with_role(self, role: str) -> int:
        query = select(func.count()).select_from(UserRole).where(UserRole.role == role)
        return await self.session.scalar(query) or 0

    async def touch(self, user_id: uuid.UUID) -> None:
        await self.session.execute(
            update(User)
            .where(User.id == user_id)
            .values(last_seen_at=func.now(), updated_at=User.updated_at)
            .execution_options(synchronize_session=False)
        )

    async def search(
        self, text: str, role: str | None, status: str | None, sort: str, limit: int, offset: int
    ) -> tuple[Sequence[User], int]:
        query = select(User).join(Profile, Profile.user_id == User.id)
        if text:
            pattern = f"%{text.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')}%"
            query = query.where(or_(User.email.ilike(pattern), Profile.alias.ilike(pattern)))
        if role:
            query = query.where(User.role_rows.any(UserRole.role == role))
        if status:
            query = query.where(User.status == status)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery())) or 0
        orders: dict[str, ColumnElement[Any]] = {
            "newest": User.created_at.desc(),
            "oldest": User.created_at.asc(),
            "active": User.last_seen_at.desc().nulls_last(),
            "alias": Profile.alias.asc(),
        }
        found = await self.session.scalars(
            _with_everything(query).order_by(orders[sort], User.id).limit(limit).offset(offset)
        )
        return found.unique().all(), total
