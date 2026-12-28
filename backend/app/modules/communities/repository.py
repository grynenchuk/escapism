"""Every query and every new or deleted community, membership or picture."""

import uuid
from collections.abc import Sequence
from typing import Any

from sqlalchemy import ColumnElement, Select, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.modules.communities.models import (
    Community,
    CommunityImage,
    CommunityImageKind,
    CommunityMember,
    CommunityPrivacy,
    MemberRole,
    MemberStatus,
)
from app.modules.users.models import Profile, User, UserStatus


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _alive() -> Select[tuple[Community]]:
    """Communities whose owner's account is active."""
    return (
        select(Community)
        .join(User, User.id == Community.owner_id)
        .where(User.status == UserStatus.ACTIVE)
        .execution_options(populate_existing=True)
    )


def _ordering(sort: str, mine: uuid.UUID | None) -> tuple[ColumnElement[Any], ...]:
    """`joined` is about one's own communities; elsewhere it means nothing and the newest come first."""
    newest = (Community.created_at.desc(), Community.id.asc())
    if sort == "members":
        people = (
            select(func.count())
            .select_from(CommunityMember)
            .join(member := aliased(User), member.id == CommunityMember.user_id)
            .where(
                CommunityMember.community_id == Community.id,
                CommunityMember.status == MemberStatus.ACTIVE,
                member.status == UserStatus.ACTIVE,
            )
            .correlate(Community)
            .scalar_subquery()
        )
        return (people.desc(), *newest)
    if sort == "name":
        return (func.lower(Community.name).asc(), Community.id.asc())
    if sort == "joined" and mine is not None:
        joined = (
            select(CommunityMember.joined_at)
            .where(CommunityMember.community_id == Community.id, CommunityMember.user_id == mine)
            .correlate(Community)
            .scalar_subquery()
        )
        return (joined.desc().nulls_last(), *newest)
    return newest


class CommunityRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def by_slug(self, slug: str) -> Community | None:
        rows = await self.session.scalars(_alive().where(Community.slug == slug))
        return rows.first()

    async def by_id(self, community_id: uuid.UUID) -> Community | None:
        rows = await self.session.scalars(_alive().where(Community.id == community_id))
        return rows.first()

    async def search(
        self, q: str, category: str, mine: uuid.UUID | None, sort: str, limit: int, offset: int
    ) -> tuple[list[Community], int]:
        """The catalogue leaves hidden communities out. A person's own list has every one of theirs."""
        query = _alive()
        if mine is None:
            query = query.where(Community.privacy != CommunityPrivacy.HIDDEN)
        else:
            joined = select(CommunityMember.community_id).where(
                CommunityMember.user_id == mine, CommunityMember.status != MemberStatus.BLOCKED
            )
            query = query.where(Community.id.in_(joined))
        if q.strip():
            pattern = f"%{_escape_like(q.strip())}%"
            query = query.where(
                or_(Community.name.ilike(pattern, escape="\\"), Community.summary.ilike(pattern, escape="\\"))
            )
        if category:
            query = query.where(Community.category == category)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        rows = await self.session.scalars(query.order_by(*_ordering(sort, mine)).limit(limit).offset(offset))
        return list(rows), total or 0

    async def categories(self) -> list[str]:
        """Those of the communities the catalogue shows, by the alphabet."""
        rows = await self.session.scalars(
            select(Community.category)
            .join(User, User.id == Community.owner_id)
            .where(
                User.status == UserStatus.ACTIVE,
                Community.privacy != CommunityPrivacy.HIDDEN,
                Community.category != "",
            )
            .distinct()
            .order_by(Community.category)
        )
        return list(rows)

    async def staff_ids(
        self,
        community_id: uuid.UUID,
        roles: Sequence[MemberRole] = (MemberRole.OWNER, MemberRole.ADMIN, MemberRole.MODERATOR),
    ) -> list[uuid.UUID]:
        """By default those who answer requests to join."""
        query = select(CommunityMember.user_id).where(
            CommunityMember.community_id == community_id,
            CommunityMember.status == MemberStatus.ACTIVE,
            CommunityMember.role.in_(roles),
        )
        return list(await self.session.scalars(query))

    async def member_counts(self, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
        if not ids:
            return {}
        rows = await self.session.execute(
            select(CommunityMember.community_id, func.count())
            .join(User, User.id == CommunityMember.user_id)
            .where(
                CommunityMember.community_id.in_(ids),
                CommunityMember.status == MemberStatus.ACTIVE,
                User.status == UserStatus.ACTIVE,
            )
            .group_by(CommunityMember.community_id)
        )
        return {community_id: count for community_id, count in rows}

    async def memberships(
        self, user_id: uuid.UUID, ids: Sequence[uuid.UUID]
    ) -> dict[uuid.UUID, CommunityMember]:
        if not ids:
            return {}
        rows = await self.session.scalars(
            select(CommunityMember)
            .where(CommunityMember.user_id == user_id, CommunityMember.community_id.in_(ids))
            .execution_options(populate_existing=True)
        )
        return {row.community_id: row for row in rows}

    async def membership(self, community_id: uuid.UUID, user_id: uuid.UUID) -> CommunityMember | None:
        return (await self.memberships(user_id, [community_id])).get(community_id)

    async def active_among(self, community_id: uuid.UUID, user_ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
        if not user_ids:
            return set()
        rows = await self.session.scalars(
            select(CommunityMember.user_id).where(
                CommunityMember.community_id == community_id,
                CommunityMember.status == MemberStatus.ACTIVE,
                CommunityMember.user_id.in_(user_ids),
            )
        )
        return set(rows)

    async def member_by_slug(
        self, community_id: uuid.UUID, user_slug: str
    ) -> tuple[CommunityMember, Profile] | None:
        rows = await self.session.execute(
            select(CommunityMember, Profile)
            .join(Profile, Profile.user_id == CommunityMember.user_id)
            .where(CommunityMember.community_id == community_id, Profile.slug == user_slug)
            .with_for_update(of=CommunityMember)
        )
        row = rows.first()
        return (row[0], row[1]) if row else None

    async def members(
        self,
        community_id: uuid.UUID,
        status: MemberStatus,
        *,
        everyone: bool,
        viewer: uuid.UUID | None,
        limit: int,
        offset: int,
    ) -> tuple[list[tuple[CommunityMember, Profile]], int]:
        """Unless `everyone`, only public profiles and the viewer's own."""
        query = (
            select(CommunityMember, Profile)
            .join(Profile, Profile.user_id == CommunityMember.user_id)
            .join(User, User.id == CommunityMember.user_id)
            .where(
                CommunityMember.community_id == community_id,
                CommunityMember.status == status,
                User.status == UserStatus.ACTIVE,
            )
        )
        if not everyone:
            shown = Profile.is_public.is_(True)
            query = query.where(shown if viewer is None else or_(shown, Profile.user_id == viewer))
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        owner_first = (CommunityMember.role != MemberRole.OWNER, CommunityMember.joined_at, Profile.user_id)
        rows = await self.session.execute(query.order_by(*owner_first).limit(limit).offset(offset))
        return [(member, profile) for member, profile in rows], total or 0

    async def add_member_once(
        self, community_id: uuid.UUID, user_id: uuid.UUID, role: MemberRole, status: MemberStatus
    ) -> None:
        await self.session.execute(
            insert(CommunityMember)
            .values(community_id=community_id, user_id=user_id, role=role, status=status)
            .on_conflict_do_nothing(index_elements=["community_id", "user_id"])
        )

    async def image(self, community_id: uuid.UUID, kind: CommunityImageKind) -> CommunityImage | None:
        rows = await self.session.scalars(
            select(CommunityImage)
            .where(CommunityImage.community_id == community_id, CommunityImage.kind == kind)
            .execution_options(populate_existing=True)
        )
        return rows.first()

    async def lock(self, community_id: uuid.UUID) -> None:
        await self.session.execute(select(Community.id).where(Community.id == community_id).with_for_update())

    async def add(self, row: Community | CommunityImage) -> None:
        self.session.add(row)
        await self.session.flush()

    async def remove(self, row: Community | CommunityMember | CommunityImage) -> None:
        await self.session.delete(row)
        await self.session.flush()

    async def names(self, ids: set[uuid.UUID]) -> dict[uuid.UUID, tuple[str, str]]:
        if not ids:
            return {}
        rows = await self.session.execute(
            select(Community.id, Community.slug, Community.name).where(Community.id.in_(ids))
        )
        return {community_id: (slug, name) for community_id, slug, name in rows}
