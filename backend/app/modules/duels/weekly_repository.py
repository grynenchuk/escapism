import uuid
from collections.abc import Sequence
from datetime import date

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.duels.models import ThemeEntry, ThemeVote, WeekTheme
from app.modules.users.models import Profile, User, UserStatus


class WeeklyRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def of_weeks(self, first: date, last: date) -> Sequence[WeekTheme]:
        query = (
            select(WeekTheme)
            .where(WeekTheme.week.between(first, last))
            .order_by(WeekTheme.week.desc(), WeekTheme.created_at, WeekTheme.id)
        )
        return (await self.session.scalars(query)).all()

    async def add(self, week: date, title: str, description: str) -> uuid.UUID | None:
        """None when the week has this theme already."""
        found: uuid.UUID | None = await self.session.scalar(
            insert(WeekTheme)
            .values(id=uuid.uuid4(), week=week, title=title, description=description)
            .on_conflict_do_nothing(index_elements=["week", "title"])
            .returning(WeekTheme.id)
        )
        return found

    async def get(self, theme_id: uuid.UUID, *, lock: bool = False) -> WeekTheme | None:
        query = select(WeekTheme).where(WeekTheme.id == theme_id).execution_options(populate_existing=True)
        if lock:
            query = query.with_for_update()
        found: WeekTheme | None = await self.session.scalar(query)
        return found

    async def unsettled(self, before: date) -> Sequence[WeekTheme]:
        query = (
            select(WeekTheme)
            .where(WeekTheme.week < before, WeekTheme.results_at.is_(None))
            .order_by(WeekTheme.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return (await self.session.scalars(query)).all()

    async def entries(self, theme_ids: Sequence[uuid.UUID]) -> Sequence[ThemeEntry]:
        """By people whose pages are open to others."""
        query = (
            select(ThemeEntry)
            .join(User, User.id == ThemeEntry.author_id)
            .join(Profile, Profile.user_id == ThemeEntry.author_id)
            .where(
                ThemeEntry.theme_id.in_(theme_ids),
                User.status == UserStatus.ACTIVE,
                Profile.is_public.is_(True),
            )
            .order_by(ThemeEntry.updated_at, ThemeEntry.author_id)
            .execution_options(populate_existing=True)
        )
        return (await self.session.scalars(query)).all()

    async def put_entry(self, theme_id: uuid.UUID, author_id: uuid.UUID, title: str, body: str) -> None:
        values = {"title": title, "body": body}
        await self.session.execute(
            insert(ThemeEntry)
            .values(theme_id=theme_id, author_id=author_id, **values)
            .on_conflict_do_update(
                index_elements=["theme_id", "author_id"], set_={**values, "updated_at": func.now()}
            )
        )

    async def remove_entry(self, theme_id: uuid.UUID, author_id: uuid.UUID) -> None:
        await self.session.execute(
            delete(ThemeEntry).where(ThemeEntry.theme_id == theme_id, ThemeEntry.author_id == author_id)
        )

    async def remove(self, theme: WeekTheme) -> None:
        await self.session.delete(theme)

    async def counts(self, theme_ids: Sequence[uuid.UUID]) -> dict[tuple[uuid.UUID, uuid.UUID], int]:
        rows = await self.session.execute(
            select(ThemeVote.theme_id, ThemeVote.author_id, func.count())
            .where(ThemeVote.theme_id.in_(theme_ids))
            .group_by(ThemeVote.theme_id, ThemeVote.author_id)
        )
        return {(theme, author): count for theme, author, count in rows}

    async def votes_of(
        self, voter_id: uuid.UUID, theme_ids: Sequence[uuid.UUID]
    ) -> dict[uuid.UUID, uuid.UUID]:
        rows = await self.session.execute(
            select(ThemeVote.theme_id, ThemeVote.author_id).where(
                ThemeVote.voter_id == voter_id, ThemeVote.theme_id.in_(theme_ids)
            )
        )
        return {theme: author for theme, author in rows}

    async def add_vote_once(self, theme_id: uuid.UUID, voter_id: uuid.UUID, author_id: uuid.UUID) -> bool:
        result = await self.session.execute(
            insert(ThemeVote)
            .values(theme_id=theme_id, voter_id=voter_id, author_id=author_id)
            .on_conflict_do_nothing()
            .returning(ThemeVote.voter_id)
        )
        return result.first() is not None
