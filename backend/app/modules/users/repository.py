"""Every query about accounts. Returns rows of `models.py`; knows no rules and never commits."""

import uuid
from collections.abc import Iterable, Sequence
from datetime import datetime
from typing import Any

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload
from sqlalchemy.sql import ColumnElement, Select

from app.modules.analytics import tracking
from app.modules.publications.models import Work, WorkStatus
from app.modules.users.models import LegalConsent, LegalDocument, Profile, Role, User, UserRole, UserStatus


def _with_everything(query: Select[tuple[User]]) -> Select[tuple[User]]:
    return query.options(joinedload(User.profile), selectinload(User.role_rows))


def seen_lately(since: datetime, now: datetime) -> tuple[ColumnElement[bool], ...]:
    """Active people who were here lately, without those whose Premium keeps that to themselves."""
    hidden = and_(Profile.hide_online.is_(True), Profile.premium_until > now)
    return (User.status == UserStatus.ACTIVE, User.last_seen_at >= since, or_(hidden.is_(None), ~hidden))


class UserRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    # Reading

    async def lock_profile(self, user_id: uuid.UUID) -> Profile:
        """The profile as it is in the database now, held until the transaction ends."""
        query = (
            select(Profile)
            .where(Profile.user_id == user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return (await self.session.scalars(query)).one()

    async def profiles(self, user_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, Profile]:
        query = select(Profile).where(Profile.user_id.in_(user_ids))
        return {row.user_id: row for row in await self.session.scalars(query)}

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

    async def count_with_role_locked(self, role: Role) -> int:
        """Locks the rows counted until the transaction ends, so two removals cannot both see "two left"."""
        query = select(UserRole.user_id).where(UserRole.role == role).with_for_update()
        return len((await self.session.scalars(query)).all())

    async def search(
        self,
        text: str,
        role: str | None,
        status: str | None,
        sort: str,
        limit: int,
        offset: int,
        *,
        created_since: datetime | None = None,
        created_before: datetime | None = None,
        seen_since: datetime | None = None,
        has_works: bool | None = None,
    ) -> tuple[Sequence[User], int]:
        query = select(User).join(Profile, Profile.user_id == User.id)
        if text:
            pattern = f"%{text.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')}%"
            query = query.where(or_(User.email.ilike(pattern), Profile.alias.ilike(pattern)))
        if role:
            query = query.where(User.role_rows.any(UserRole.role == role))
        if status:
            query = query.where(User.status == status)
        if created_since:
            query = query.where(User.created_at >= created_since)
        if created_before:
            query = query.where(User.created_at < created_before)
        if seen_since:
            query = query.where(User.last_seen_at >= seen_since)
        published = and_(Work.author_id == User.id, Work.status == WorkStatus.PUBLISHED)
        if has_works is not None:
            some = select(Work.id).where(published).exists()
            query = query.where(some if has_works else ~some)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery())) or 0
        orders: dict[str, ColumnElement[Any]] = {
            "newest": User.created_at.desc(),
            "oldest": User.created_at.asc(),
            "active": User.last_seen_at.desc().nulls_last(),
            "alias": Profile.alias.asc(),
            "works": select(func.count()).where(published).scalar_subquery().desc(),
        }
        found = await self.session.scalars(
            _with_everything(query).order_by(orders[sort], User.id).limit(limit).offset(offset)
        )
        return found.unique().all(), total

    async def ids_with_roles(self, roles: Sequence[Role]) -> list[uuid.UUID]:
        query = (
            select(UserRole.user_id)
            .join(User, User.id == UserRole.user_id)
            .where(UserRole.role.in_(roles), User.status == UserStatus.ACTIVE)
            .distinct()
        )
        return list(await self.session.scalars(query))

    async def published_counts(self, user_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
        rows = await self.session.execute(
            select(Work.author_id, func.count())
            .where(Work.author_id.in_(user_ids), Work.status == WorkStatus.PUBLISHED)
            .group_by(Work.author_id)
        )
        return {author: int(count) for author, count in rows.all()}

    # Writing

    async def create(
        self,
        *,
        email: str,
        alias: str,
        slug: str,
        role: str,
        password_hash: str | None,
        google_sub: str | None,
        email_verified_at: datetime | None,
    ) -> User:
        user = User(
            id=uuid.uuid4(),
            email=email,
            password_hash=password_hash,
            google_sub=google_sub,
            email_verified_at=email_verified_at,
        )
        user.profile = Profile(alias=alias, slug=slug)
        user.role_rows = [UserRole(role=role)]
        self.session.add(user)
        await self.session.flush()
        return user

    async def add_consents(
        self, user_id: uuid.UUID, documents: Iterable[LegalDocument], version: str
    ) -> None:
        self.session.add_all(
            LegalConsent(user_id=user_id, document=document, version=version) for document in documents
        )
        await self.session.flush()

    def set_roles(self, user: User, roles: Iterable[str], granted_by: uuid.UUID | None) -> None:
        """Keeps the rows of roles that stay, so their grant dates and grantors stay too."""
        wanted = set(roles)
        kept = [row for row in user.role_rows if row.role in wanted]
        have = {row.role for row in kept}
        user.role_rows = kept + [
            UserRole(role=role, granted_by=granted_by) for role in sorted(wanted) if role not in have
        ]

    async def touch(self, user_id: uuid.UUID) -> None:
        """Last seen, without loading the account or changing `updated_at`."""
        await self.session.execute(
            update(User)
            .where(User.id == user_id)
            .values(last_seen_at=func.now(), updated_at=User.updated_at)
            .execution_options(synchronize_session=False)
        )
        await tracking.mark_active(self.session, user_id)

    async def online(self, since: datetime, now: datetime) -> int:
        """How many were here lately, without those whose Premium keeps them out of the count."""
        query = (
            select(func.count())
            .select_from(User)
            .join(Profile, Profile.user_id == User.id)
            .where(*seen_lately(since, now))
        )
        return (await self.session.scalar(query)) or 0

    async def is_online(self, user_id: uuid.UUID, since: datetime, now: datetime) -> bool:
        """Whether this person was here lately and does not keep it to themselves."""
        return user_id in await self.online_among([user_id], since, now)

    async def online_among(self, ids: list[uuid.UUID], since: datetime, now: datetime) -> set[uuid.UUID]:
        query = (
            select(User.id)
            .join(Profile, Profile.user_id == User.id)
            .where(User.id.in_(ids), *seen_lately(since, now))
        )
        return set(await self.session.scalars(query))

    async def is_photo(self, media_id: uuid.UUID) -> bool:
        found = await self.session.scalar(select(Profile.user_id).where(Profile.photo_id == media_id))
        return found is not None

    async def delete(self, user: User) -> None:
        await self.session.delete(user)
