import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import ColumnElement, and_, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.duels.models import Duel, DuelStatus, DuelText, DuelVote
from app.modules.users.models import User, UserStatus


def _of(user_id: uuid.UUID) -> ColumnElement[bool]:
    return or_(Duel.challenger_id == user_id, Duel.opponent_id == user_id)


def _still_open(now: datetime) -> ColumnElement[bool]:
    """Waiting for an answer, or accepted and not yet over."""
    return or_(
        and_(Duel.status == DuelStatus.PENDING, Duel.respond_by > now),
        and_(
            Duel.status == DuelStatus.ACCEPTED,
            Duel.results_at.is_(None),
            func.coalesce(Duel.voting_close_at, Duel.writing_close_at) > now,
        ),
    )


class DuelRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, duel_id: uuid.UUID, *, lock: bool = False) -> Duel | None:
        query = select(Duel).where(Duel.id == duel_id).limit(1)
        if lock:
            query = query.with_for_update().execution_options(populate_existing=True)
        found: Duel | None = await self.session.scalar(query)
        return found

    async def page(self, mine: uuid.UUID | None, limit: int, offset: int) -> tuple[Sequence[Duel], int]:
        """Someone's own duels, or else every duel both sides agreed to, newest first."""
        active = select(User.id).where(User.status == UserStatus.ACTIVE)
        where = [
            Duel.challenger_id.in_(active),
            Duel.opponent_id.in_(active),
            _of(mine) if mine else Duel.status == DuelStatus.ACCEPTED,
        ]
        total = await self.session.scalar(select(func.count()).select_from(Duel).where(*where))
        rows = await self.session.scalars(
            select(Duel).where(*where).order_by(Duel.created_at.desc(), Duel.id).limit(limit).offset(offset)
        )
        return rows.all(), total or 0

    async def open_between(self, one: uuid.UUID, two: uuid.UUID, now: datetime) -> bool:
        query = select(Duel.id).where(_of(one), _of(two), _still_open(now)).limit(1)
        return await self.session.scalar(query) is not None

    async def open_challenges(self, user_id: uuid.UUID, now: datetime) -> int:
        query = select(func.count()).select_from(Duel).where(Duel.challenger_id == user_id, _still_open(now))
        return await self.session.scalar(query) or 0

    async def texts(self, duel_ids: Sequence[uuid.UUID]) -> Sequence[DuelText]:
        return (await self.session.scalars(select(DuelText).where(DuelText.duel_id.in_(duel_ids)))).all()

    async def put_text(self, duel_id: uuid.UUID, author_id: uuid.UUID, title: str, body: str) -> None:
        values = {"title": title, "body": body}
        await self.session.execute(
            insert(DuelText)
            .values(duel_id=duel_id, author_id=author_id, **values)
            .on_conflict_do_update(
                index_elements=["duel_id", "author_id"], set_={**values, "updated_at": func.now()}
            )
        )

    async def counts(self, duel_ids: Sequence[uuid.UUID]) -> dict[tuple[uuid.UUID, uuid.UUID], int]:
        rows = await self.session.execute(
            select(DuelVote.duel_id, DuelVote.choice_id, func.count())
            .where(DuelVote.duel_id.in_(duel_ids))
            .group_by(DuelVote.duel_id, DuelVote.choice_id)
        )
        return {(duel, choice): count for duel, choice, count in rows}

    async def votes_of(
        self, voter_id: uuid.UUID, duel_ids: Sequence[uuid.UUID]
    ) -> dict[uuid.UUID, uuid.UUID]:
        rows = await self.session.execute(
            select(DuelVote.duel_id, DuelVote.choice_id).where(
                DuelVote.voter_id == voter_id, DuelVote.duel_id.in_(duel_ids)
            )
        )
        return {duel: choice for duel, choice in rows}

    async def add_vote_once(self, duel_id: uuid.UUID, voter_id: uuid.UUID, choice_id: uuid.UUID) -> bool:
        result = await self.session.execute(
            insert(DuelVote)
            .values(duel_id=duel_id, voter_id=voter_id, choice_id=choice_id)
            .on_conflict_do_nothing()
            .returning(DuelVote.voter_id)
        )
        return result.first() is not None

    async def votes_cast(self, voter_id: uuid.UUID) -> int:
        found = await self.session.scalar(
            select(func.count()).select_from(DuelVote).where(DuelVote.voter_id == voter_id)
        )
        return found or 0

    async def totals(self, user_id: uuid.UUID) -> tuple[int, int]:
        """Duels in which both wrote and that are over, and how many of them this person won."""
        both = select(DuelText.duel_id).group_by(DuelText.duel_id).having(func.count() == 2)
        row = (
            await self.session.execute(
                select(func.count(), func.count().filter(Duel.winner_id == user_id)).where(
                    _of(user_id), Duel.results_at.is_not(None), Duel.id.in_(both)
                )
            )
        ).one()
        return int(row[0]), int(row[1])
