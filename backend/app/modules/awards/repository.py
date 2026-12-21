"""Every query and every new award."""

import uuid
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.awards.models import Award, AwardKind, AwardStatus
from app.modules.contests.models import Contest
from app.modules.users.models import Profile


class AwardRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def add_once(self, **values: Any) -> Award | None:
        """None when the same award is already held."""
        return await self.session.scalar(
            insert(Award)
            .values(id=uuid.uuid4(), **values)
            .on_conflict_do_nothing(
                index_elements=[Award.dedupe_key], index_where=text("status = 'confirmed'")
            )
            .returning(Award)
        )

    async def get(self, award_id: uuid.UUID, *, lock: bool = False) -> Award | None:
        query = select(Award).where(Award.id == award_id).execution_options(populate_existing=True)
        if lock:
            query = query.with_for_update()
        rows = await self.session.scalars(query)
        return rows.first()

    async def of_user(self, user_id: uuid.UUID) -> list[tuple[Award, str | None]]:
        rows = await self.session.execute(
            select(Award, Contest.slug)
            .outerjoin(Contest, Contest.id == Award.contest_id)
            .where(Award.user_id == user_id, Award.status == AwardStatus.CONFIRMED)
            .order_by(Award.created_at.desc(), Award.place.nulls_last(), Award.id)
        )
        return [(award, slug) for award, slug in rows]

    async def with_slug(self, award_id: uuid.UUID) -> tuple[Award, str | None] | None:
        rows = await self.session.execute(
            select(Award, Contest.slug)
            .outerjoin(Contest, Contest.id == Award.contest_id)
            .where(Award.id == award_id)
        )
        row = rows.first()
        return (row[0], row[1]) if row else None

    async def of_contest(self, contest_id: uuid.UUID) -> list[Award]:
        rows = await self.session.scalars(
            select(Award)
            .where(Award.contest_id == contest_id, Award.status == AwardStatus.CONFIRMED)
            .order_by(Award.place.nulls_last(), Award.kind, Award.entry_title)
            .execution_options(populate_existing=True)
        )
        return list(rows)

    async def counts(self, user_id: uuid.UUID) -> tuple[int, int]:
        """(awards that count, first places among them)."""
        first_place = (Award.kind == AwardKind.PLACE) & (Award.place == 1)
        row = (
            await self.session.execute(
                select(func.count(), func.count().filter(first_place)).where(
                    Award.user_id == user_id,
                    Award.status == AwardStatus.CONFIRMED,
                    Award.counts.is_(True),
                    Award.kind != AwardKind.PARTICIPANT,
                )
            )
        ).one()
        return int(row[0]), int(row[1])

    async def search(
        self, user_id: uuid.UUID | None, limit: int, offset: int
    ) -> tuple[list[tuple[Award, str | None, Profile]], int]:
        where = [] if user_id is None else [Award.user_id == user_id]
        total = await self.session.scalar(select(func.count()).select_from(Award).where(*where))
        rows = await self.session.execute(
            select(Award, Contest.slug, Profile)
            .outerjoin(Contest, Contest.id == Award.contest_id)
            .join(Profile, Profile.user_id == Award.user_id)
            .where(*where)
            .order_by(Award.created_at.desc(), Award.id)
            .limit(limit)
            .offset(offset)
        )
        return [(award, slug, profile) for award, slug, profile in rows], total or 0
