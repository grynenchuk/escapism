"""Every query on contests and their entries."""

import uuid
from collections.abc import Sequence

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.contests.models import Contest, ContestEntry, ContestJudge, ContestScore, ContestVote
from app.modules.publications.models import Work, WorkStatus
from app.modules.users.models import User, UserStatus


class ContestRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def all(self, limit: int) -> Sequence[Contest]:
        """Running ones first, the nearest deadline on top; then finished ones, the latest first."""
        order = (Contest.completed_at.desc().nulls_first(), Contest.closes_at)
        return (await self.session.scalars(select(Contest).order_by(*order).limit(limit))).all()

    async def get(self, contest_id: uuid.UUID, *, lock: bool = False) -> Contest | None:
        query = select(Contest).where(Contest.id == contest_id)
        if lock:
            query = query.with_for_update()
        row: Contest | None = await self.session.scalar(query)
        return row

    async def entries(self, contest_ids: Sequence[uuid.UUID]) -> Sequence[ContestEntry]:
        """Entries whose work is still published and whose author is still active, placed ones first."""
        query = (
            select(ContestEntry)
            .join(Work, Work.id == ContestEntry.work_id)
            .join(User, User.id == ContestEntry.user_id)
            .where(
                ContestEntry.contest_id.in_(contest_ids),
                Work.status == WorkStatus.PUBLISHED,
                User.status == UserStatus.ACTIVE,
            )
            .order_by(ContestEntry.place.asc().nulls_last(), ContestEntry.created_at)
        )
        return (await self.session.scalars(query)).unique().all()

    async def entry_of(self, contest_id: uuid.UUID, user_id: uuid.UUID) -> ContestEntry | None:
        query = select(ContestEntry).where(
            ContestEntry.contest_id == contest_id, ContestEntry.user_id == user_id
        )
        return (await self.session.scalars(query)).unique().first()

    async def judges(self, contest_ids: Sequence[uuid.UUID]) -> Sequence[ContestJudge]:
        query = select(ContestJudge).where(ContestJudge.contest_id.in_(contest_ids))
        return (await self.session.scalars(query)).unique().all()

    async def is_judge(self, contest_id: uuid.UUID, user_id: uuid.UUID) -> bool:
        return await self.session.get(ContestJudge, (contest_id, user_id)) is not None

    async def add_judge(self, contest_id: uuid.UUID, user_id: uuid.UUID) -> None:
        await self.session.execute(
            insert(ContestJudge).values(contest_id=contest_id, user_id=user_id).on_conflict_do_nothing()
        )

    async def remove_judge(self, contest_id: uuid.UUID, user_id: uuid.UUID) -> None:
        """Their marks go with them."""
        entries = select(ContestEntry.id).where(ContestEntry.contest_id == contest_id)
        await self.session.execute(
            delete(ContestScore).where(ContestScore.judge_id == user_id, ContestScore.entry_id.in_(entries))
        )
        await self.session.execute(
            delete(ContestJudge).where(ContestJudge.contest_id == contest_id, ContestJudge.user_id == user_id)
        )

    async def set_score(self, entry_id: uuid.UUID, judge_id: uuid.UUID, score: int) -> None:
        statement = insert(ContestScore).values(entry_id=entry_id, judge_id=judge_id, score=score)
        await self.session.execute(
            statement.on_conflict_do_update(index_elements=["entry_id", "judge_id"], set_={"score": score})
        )

    async def scores(self, entry_ids: Sequence[uuid.UUID]) -> Sequence[ContestScore]:
        query = select(ContestScore).where(ContestScore.entry_id.in_(entry_ids))
        return (await self.session.scalars(query)).all()

    async def set_vote(self, contest_id: uuid.UUID, user_id: uuid.UUID, entry_id: uuid.UUID) -> None:
        statement = insert(ContestVote).values(contest_id=contest_id, user_id=user_id, entry_id=entry_id)
        await self.session.execute(
            statement.on_conflict_do_update(
                index_elements=["contest_id", "user_id"], set_={"entry_id": entry_id}
            )
        )

    async def vote_counts(self, entry_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
        rows = await self.session.execute(
            select(ContestVote.entry_id, func.count())
            .where(ContestVote.entry_id.in_(entry_ids))
            .group_by(ContestVote.entry_id)
        )
        return {entry_id: count for entry_id, count in rows.all()}

    async def votes_of(self, user_id: uuid.UUID) -> set[uuid.UUID]:
        query = select(ContestVote.entry_id).where(ContestVote.user_id == user_id)
        return set(await self.session.scalars(query))

    def add(self, row: Contest | ContestEntry) -> None:
        self.session.add(row)

    async def remove(self, entry: ContestEntry) -> None:
        await self.session.delete(entry)
