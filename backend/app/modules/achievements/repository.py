"""Every query and every new or changed row of statistics and achievements."""

import uuid
from datetime import date, datetime

from sqlalchemy import case, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.achievements.models import (
    Achievement,
    AuthorDay,
    AuthorStats,
    AuthorWork,
    LedgerState,
    UserAchievement,
    WorkKind,
)
from app.modules.users.models import User, UserStatus

# Shorter texts are not counted as works: an empty page is not a poem.
MIN_WORDS = 5


class AchievementRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    # Statistics

    async def locked_stats(self, user_id: uuid.UUID) -> AuthorStats:
        """One refresh of an author at a time."""
        await self.session.execute(insert(AuthorStats).values(user_id=user_id).on_conflict_do_nothing())
        rows = await self.session.scalars(
            select(AuthorStats)
            .where(AuthorStats.user_id == user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return rows.one()

    async def stats(self, user_id: uuid.UUID) -> AuthorStats | None:
        return await self.session.get(AuthorStats, user_id, populate_existing=True)

    async def ledger_row(self, work_id: uuid.UUID) -> AuthorWork | None:
        return await self.session.get(AuthorWork, work_id)

    async def ledger_of(self, user_id: uuid.UUID) -> list[AuthorWork]:
        rows = await self.session.scalars(select(AuthorWork).where(AuthorWork.user_id == user_id))
        return list(rows)

    async def add_ledger_row(self, row: AuthorWork) -> None:
        self.session.add(row)
        await self.session.flush()

    async def work_totals(self, user_id: uuid.UUID) -> dict[str, int]:
        """The same text published twice is one work."""
        once = (
            select(func.min(AuthorWork.kind).label("kind"), func.max(AuthorWork.words).label("words"))
            .where(
                AuthorWork.user_id == user_id,
                AuthorWork.state == LedgerState.PUBLISHED,
                AuthorWork.words >= MIN_WORDS,
            )
            .group_by(AuthorWork.content_hash)
            .subquery()
        )
        row = (
            await self.session.execute(
                select(
                    func.count(),
                    func.coalesce(func.sum(case((once.c.kind == WorkKind.POETRY.value, 1), else_=0)), 0),
                    func.coalesce(func.sum(case((once.c.kind == WorkKind.PROSE.value, 1), else_=0)), 0),
                    func.coalesce(func.sum(once.c.words), 0),
                    func.coalesce(func.max(once.c.words), 0),
                )
            )
        ).one()
        names = ("works", "poems", "prose", "words", "longest_work")
        return {name: int(value) for name, value in zip(names, row, strict=True)}

    async def texts(self, user_id: uuid.UUID) -> list[tuple[str, int, datetime]]:
        """The kind, the words and the first publication of each text that counts; the same text published
        twice is one."""
        rows = await self.session.execute(
            select(
                func.min(AuthorWork.kind),
                func.max(AuthorWork.words),
                func.min(AuthorWork.first_published_at),
            )
            .where(
                AuthorWork.user_id == user_id,
                AuthorWork.state == LedgerState.PUBLISHED,
                AuthorWork.words >= MIN_WORDS,
            )
            .group_by(AuthorWork.content_hash)
        )
        return [(kind, words, moment) for kind, words, moment in rows]

    async def add_day(self, user_id: uuid.UUID, day: date) -> None:
        await self.session.execute(
            insert(AuthorDay).values(user_id=user_id, day=day).on_conflict_do_nothing()
        )

    async def days(self, user_id: uuid.UUID) -> list[date]:
        rows = await self.session.scalars(select(AuthorDay.day).where(AuthorDay.user_id == user_id))
        return list(rows)

    async def published_dates(self, user_id: uuid.UUID, since: datetime) -> list[datetime]:
        rows = await self.session.scalars(
            select(AuthorWork.first_published_at).where(
                AuthorWork.user_id == user_id,
                AuthorWork.state == LedgerState.PUBLISHED,
                AuthorWork.words >= MIN_WORDS,
                AuthorWork.first_published_at >= since,
            )
        )
        return list(rows)

    async def active_user_ids(self) -> list[uuid.UUID]:
        rows = await self.session.scalars(select(User.id).where(User.status == UserStatus.ACTIVE))
        return list(rows)

    # Achievements

    async def definitions(self, *, everything: bool = False) -> list[Achievement]:
        query = select(Achievement).order_by(Achievement.position, Achievement.title)
        if not everything:
            query = query.where(Achievement.is_active.is_(True), Achievement.archived_at.is_(None))
        rows = await self.session.scalars(query.execution_options(populate_existing=True))
        return list(rows)

    async def definition(self, achievement_id: uuid.UUID) -> Achievement | None:
        return await self.session.get(Achievement, achievement_id)

    async def by_code(self, code: str) -> Achievement | None:
        rows = await self.session.scalars(select(Achievement).where(Achievement.code == code))
        return rows.first()

    async def add_definition(self, row: Achievement) -> None:
        self.session.add(row)
        await self.session.flush()

    async def remove_definition(self, row: Achievement) -> None:
        await self.session.delete(row)
        await self.session.flush()

    async def anyone_has(self, achievement_id: uuid.UUID) -> bool:
        query = select(UserAchievement.user_id).where(UserAchievement.achievement_id == achievement_id)
        return await self.session.scalar(query.limit(1)) is not None

    async def earned(self, user_id: uuid.UUID) -> list[UserAchievement]:
        rows = await self.session.scalars(
            select(UserAchievement)
            .where(UserAchievement.user_id == user_id)
            .order_by(UserAchievement.earned_at.desc())
            .execution_options(populate_existing=True)
        )
        return list(rows)

    async def earned_one(self, user_id: uuid.UUID, achievement_id: uuid.UUID) -> UserAchievement | None:
        return await self.session.get(UserAchievement, (user_id, achievement_id))

    async def grant_once(self, user_id: uuid.UUID, achievement_id: uuid.UUID) -> bool:
        """False where it is held, or was revoked."""
        added = await self.session.scalar(
            insert(UserAchievement)
            .values(user_id=user_id, achievement_id=achievement_id)
            .on_conflict_do_nothing()
            .returning(UserAchievement.user_id)
        )
        return added is not None

    async def holders(self) -> dict[uuid.UUID, int]:
        rows = await self.session.execute(
            select(UserAchievement.achievement_id, func.count())
            .where(UserAchievement.revoked_at.is_(None))
            .group_by(UserAchievement.achievement_id)
        )
        return {achievement_id: count for achievement_id, count in rows}

    async def shares(self) -> dict[uuid.UUID, float]:
        """What part of the active users holds each achievement, in percent."""
        active = User.status == UserStatus.ACTIVE
        everyone = await self.session.scalar(select(func.count()).select_from(User).where(active)) or 1
        rows = await self.session.execute(
            select(UserAchievement.achievement_id, func.count())
            .join(User, User.id == UserAchievement.user_id)
            .where(UserAchievement.revoked_at.is_(None), active)
            .group_by(UserAchievement.achievement_id)
        )
        return {achievement_id: round(count * 100 / everyone, 1) for achievement_id, count in rows}

    async def revoke(self, user_id: uuid.UUID, achievement_id: uuid.UUID, reason: str) -> bool:
        done = await self.session.scalar(
            update(UserAchievement)
            .where(
                UserAchievement.user_id == user_id,
                UserAchievement.achievement_id == achievement_id,
                UserAchievement.revoked_at.is_(None),
            )
            .values(revoked_at=func.now(), revoke_reason=reason)
            .returning(UserAchievement.user_id)
        )
        return done is not None
