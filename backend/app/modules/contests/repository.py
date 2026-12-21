"""Every query and every new or deleted contest, entry, ballot or decision."""

import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import Text, case, cast, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.contests.models import (
    Contest,
    ContestBallot,
    ContestDecision,
    ContestEntry,
    ContestStatus,
    EntryStatus,
)
from app.modules.users.models import User, UserStatus


class ContestRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    # Contests

    async def by_slug(self, slug: str, *, lock: bool = False) -> Contest | None:
        query = select(Contest).where(Contest.slug == slug).execution_options(populate_existing=True)
        if lock:
            query = query.with_for_update()
        rows = await self.session.scalars(query)
        return rows.first()

    async def by_id(self, contest_id: uuid.UUID, *, lock: bool = False) -> Contest | None:
        query = select(Contest).where(Contest.id == contest_id).execution_options(populate_existing=True)
        if lock:
            query = query.with_for_update()
        rows = await self.session.scalars(query)
        return rows.first()

    async def search(
        self, mine: uuid.UUID | None, phase: str | None, now: datetime, limit: int, offset: int
    ) -> tuple[list[Contest], int]:
        """Without `mine`, the published contests. With it, the ones this person runs or has entered."""
        query = select(Contest)
        if mine is None:
            active = select(User.id).where(User.status == UserStatus.ACTIVE)
            query = query.where(Contest.status == ContestStatus.PUBLISHED, Contest.curator_id.in_(active))
        else:
            entered = select(ContestEntry.contest_id).where(ContestEntry.author_id == mine)
            query = query.where(
                or_(
                    Contest.curator_id == mine,
                    Contest.id.in_(entered) & (Contest.status != ContestStatus.DRAFT),
                )
            )
        if phase == "upcoming":
            query = query.where(or_(Contest.submissions_open_at.is_(None), Contest.submissions_open_at > now))
        elif phase == "submissions":
            query = query.where(Contest.submissions_open_at <= now, Contest.submissions_close_at > now)
        elif phase == "voting":
            query = query.where(Contest.submissions_close_at <= now, Contest.voting_close_at > now)
        elif phase == "finished":
            query = query.where(Contest.voting_close_at <= now)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        over = func.coalesce(Contest.voting_close_at <= now, False)
        # Running ones by the nearest end; finished ones after them, the latest first.
        nearest = case((over, None), else_=Contest.voting_close_at)
        ordered = query.order_by(
            over, nearest.asc().nulls_last(), Contest.voting_close_at.desc().nulls_last(), Contest.id
        )
        rows = await self.session.scalars(ordered.limit(limit).offset(offset))
        return list(rows), total or 0

    async def entry_counts(self, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
        if not ids:
            return {}
        rows = await self.session.execute(
            select(ContestEntry.contest_id, func.count())
            .where(ContestEntry.contest_id.in_(ids), ContestEntry.status == EntryStatus.ACTIVE)
            .group_by(ContestEntry.contest_id)
        )
        return {contest_id: count for contest_id, count in rows}

    async def own_entry_counts(self, user_id: uuid.UUID, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
        if not ids:
            return {}
        rows = await self.session.execute(
            select(ContestEntry.contest_id, func.count())
            .where(ContestEntry.contest_id.in_(ids), ContestEntry.author_id == user_id)
            .group_by(ContestEntry.contest_id)
        )
        return {contest_id: count for contest_id, count in rows}

    # Entries

    async def has_entries(self, contest_id: uuid.UUID) -> bool:
        query = select(ContestEntry.id).where(ContestEntry.contest_id == contest_id).limit(1)
        return await self.session.scalar(query) is not None

    async def participants(self, contest_id: uuid.UUID) -> set[uuid.UUID]:
        rows = await self.session.scalars(
            select(ContestEntry.author_id).where(ContestEntry.contest_id == contest_id).distinct()
        )
        return set(rows)

    async def entries_of(self, contest_id: uuid.UUID, author_id: uuid.UUID) -> list[ContestEntry]:
        rows = await self.session.scalars(
            select(ContestEntry).where(
                ContestEntry.contest_id == contest_id, ContestEntry.author_id == author_id
            )
        )
        return list(rows)

    async def entry(self, contest_id: uuid.UUID, entry_id: uuid.UUID) -> ContestEntry | None:
        rows = await self.session.scalars(
            select(ContestEntry)
            .where(ContestEntry.id == entry_id, ContestEntry.contest_id == contest_id)
            .execution_options(populate_existing=True)
        )
        return rows.first()

    async def active_entries(self, contest_id: uuid.UUID) -> list[ContestEntry]:
        rows = await self.session.scalars(
            select(ContestEntry)
            .where(ContestEntry.contest_id == contest_id, ContestEntry.status == EntryStatus.ACTIVE)
            .order_by(ContestEntry.created_at, ContestEntry.id)
        )
        return list(rows)

    async def entries_page(
        self,
        contest_id: uuid.UUID,
        *,
        everything: bool,
        own_only: bool,
        viewer: uuid.UUID | None,
        shuffle: str | None,
        limit: int,
        offset: int,
    ) -> tuple[list[ContestEntry], int]:
        """Unless `everything`, removed entries are shown only to their author. With `own_only`, nobody
        else's are given. With `shuffle`, the order is random but the same for the same seed."""
        query = select(ContestEntry).where(ContestEntry.contest_id == contest_id)
        if own_only:
            query = query.where(ContestEntry.author_id == viewer)
        elif not everything:
            shown = ContestEntry.status == EntryStatus.ACTIVE
            query = query.where(shown if viewer is None else or_(shown, ContestEntry.author_id == viewer))
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        if shuffle is None:
            ordered = query.order_by(ContestEntry.created_at, ContestEntry.id)
        else:
            ordered = query.order_by(func.md5(cast(ContestEntry.id, Text) + shuffle))
        rows = await self.session.scalars(ordered.limit(limit).offset(offset))
        return list(rows), total or 0

    # Ballots and results

    async def ballot(self, contest_id: uuid.UUID, user_id: uuid.UUID) -> ContestBallot | None:
        return (await self.ballots_of(user_id, [contest_id])).get(contest_id)

    async def ballots_of(
        self, user_id: uuid.UUID, ids: Sequence[uuid.UUID]
    ) -> dict[uuid.UUID, ContestBallot]:
        if not ids:
            return {}
        rows = await self.session.scalars(
            select(ContestBallot).where(ContestBallot.user_id == user_id, ContestBallot.contest_id.in_(ids))
        )
        return {row.contest_id: row for row in rows}

    async def ballots(self, contest_id: uuid.UUID) -> list[ContestBallot]:
        rows = await self.session.scalars(select(ContestBallot).where(ContestBallot.contest_id == contest_id))
        return list(rows)

    async def add_ballot_once(
        self, contest_id: uuid.UUID, user_id: uuid.UUID, choices: Sequence[uuid.UUID | None]
    ) -> bool:
        """False if this person has already voted."""
        first, second, third = choices
        statement = (
            insert(ContestBallot)
            .values(
                contest_id=contest_id,
                user_id=user_id,
                first_entry_id=first,
                second_entry_id=second,
                third_entry_id=third,
            )
            .on_conflict_do_nothing(index_elements=["contest_id", "user_id"])
            .returning(ContestBallot.user_id)
        )
        return (await self.session.execute(statement)).first() is not None

    async def participation_count(self, user_id: uuid.UUID, now: datetime) -> int:
        """Contests whose submissions closed with an active entry of this person still in."""
        found = await self.session.scalar(
            select(func.count(func.distinct(Contest.id)))
            .select_from(ContestEntry)
            .join(Contest, Contest.id == ContestEntry.contest_id)
            .where(
                ContestEntry.author_id == user_id,
                ContestEntry.status == EntryStatus.ACTIVE,
                Contest.status == ContestStatus.PUBLISHED,
                Contest.submissions_close_at <= now,
            )
        )
        return found or 0

    async def decisions(self, contest_id: uuid.UUID) -> list[ContestDecision]:
        rows = await self.session.scalars(
            select(ContestDecision)
            .where(ContestDecision.contest_id == contest_id)
            .order_by(ContestDecision.revision.desc())
        )
        return list(rows)

    async def add_decision(self, row: ContestDecision) -> None:
        self.session.add(row)
        await self.session.flush()

    async def add(self, row: Contest | ContestEntry) -> None:
        self.session.add(row)
        await self.session.flush()

    async def remove(self, row: Contest | ContestEntry) -> None:
        await self.session.delete(row)
        await self.session.flush()
