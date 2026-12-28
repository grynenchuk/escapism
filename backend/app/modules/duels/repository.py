import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import ColumnElement, Subquery, and_, case, delete, func, or_, select, union_all
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.duels.models import (
    Duel,
    DuelMember,
    DuelStatus,
    DuelText,
    DuelVote,
    Outcome,
    Side,
    ThemeEntry,
    WeekTheme,
)
from app.modules.users.models import Profile, User, UserStatus

# On the winning side, for a row of `duel_members` joined to its duel.
_WON = or_(
    and_(DuelMember.side == Side.CHALLENGER, Duel.winner_id == Duel.challenger_id),
    and_(DuelMember.side == Side.OPPONENT, Duel.winner_id == Duel.opponent_id),
)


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
        query = select(Duel).where(Duel.id == duel_id).execution_options(populate_existing=True)
        if lock:
            query = query.with_for_update()
        found: Duel | None = await self.session.scalar(query)
        return found

    async def page(self, mine: uuid.UUID | None, limit: int, offset: int) -> tuple[Sequence[Duel], int]:
        """Someone's own duels, or else every duel both sides agreed to, newest first."""
        active = select(User.id).where(User.status == UserStatus.ACTIVE)
        where = [
            Duel.challenger_id.in_(active),
            Duel.opponent_id.in_(active),
            Duel.id.in_(select(DuelMember.duel_id).where(DuelMember.user_id == mine))
            if mine
            else Duel.status == DuelStatus.ACCEPTED,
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

    async def voters(self, duel_id: uuid.UUID, choice_id: uuid.UUID) -> Sequence[Profile]:
        """Who voted for one side, first to last."""
        query = (
            select(Profile)
            .join(DuelVote, DuelVote.voter_id == Profile.user_id)
            .join(User, User.id == Profile.user_id)
            .where(
                DuelVote.duel_id == duel_id,
                DuelVote.choice_id == choice_id,
                User.status == UserStatus.ACTIVE,
            )
            .order_by(DuelVote.created_at, DuelVote.voter_id)
        )
        return (await self.session.scalars(query)).all()

    async def votes_cast(self, voter_id: uuid.UUID) -> int:
        found = await self.session.scalar(
            select(func.count()).select_from(DuelVote).where(DuelVote.voter_id == voter_id)
        )
        return found or 0

    async def remove_member(self, duel_id: uuid.UUID, user_id: uuid.UUID) -> None:
        await self.session.execute(
            delete(DuelMember).where(DuelMember.duel_id == duel_id, DuelMember.user_id == user_id)
        )

    async def totals(self, user_id: uuid.UUID) -> tuple[int, int]:
        """Duels in which both sides wrote and that are over, and how many of them this person won."""
        row = (
            await self.session.execute(
                select(func.count(), func.count().filter(_WON))
                .select_from(DuelMember)
                .join(Duel, Duel.id == DuelMember.duel_id)
                .where(
                    DuelMember.user_id == user_id,
                    Duel.outcome.in_([Outcome.WIN, Outcome.DRAW, Outcome.FEW_VOTES]),
                )
            )
        ).one()
        return int(row[0]), int(row[1])

    async def ranking(
        self, since: datetime | None, limit: int, viewer: uuid.UUID | None
    ) -> list[tuple[Profile, int, int, int]]:
        """The best and, wherever they stand, the viewer: the person, their place, wins and draws."""
        table = _standings(since)
        rows = await self.session.execute(
            select(Profile, table.c.place, table.c.wins, table.c.draws)
            .join(table, table.c.user_id == Profile.user_id)
            .where(or_(table.c.row <= limit, table.c.user_id == viewer))
            .order_by(table.c.row)
        )
        return [(profile, place, wins, draws) for profile, place, wins, draws in rows]


def _standings(since: datetime | None) -> Subquery:
    """A win is a point and a draw half of one, in duels and in the themes of the week alike."""
    duels = (
        select(
            DuelMember.user_id.label("user_id"),
            case((_WON, 1), else_=0).label("win"),
            case((Duel.outcome == Outcome.DRAW, 1), else_=0).label("draw"),
        )
        .join(Duel, Duel.id == DuelMember.duel_id)
        .where(Duel.status == DuelStatus.ACCEPTED, Duel.results_at.is_not(None))
    )
    themes = (
        select(
            ThemeEntry.author_id,
            case((ThemeEntry.result == "win", 1), else_=0),
            case((ThemeEntry.result == "draw", 1), else_=0),
        )
        .join(WeekTheme, WeekTheme.id == ThemeEntry.theme_id)
        .where(ThemeEntry.result.is_not(None), WeekTheme.duel_id.is_(None))
    )
    if since is not None:
        duels = duels.where(Duel.results_at >= since)
        themes = themes.where(WeekTheme.results_at >= since)
    each = union_all(duels, themes).subquery()
    wins, draws = func.sum(each.c.win), func.sum(each.c.draw)
    best = ((wins * 2 + draws).desc(), wins.desc())
    return (
        select(
            each.c.user_id,
            wins.label("wins"),
            draws.label("draws"),
            func.rank().over(order_by=best).label("place"),
            func.row_number().over(order_by=(*best, each.c.user_id)).label("row"),
        )
        .join(User, User.id == each.c.user_id)
        .join(Profile, Profile.user_id == each.c.user_id)
        .where(User.status == UserStatus.ACTIVE, Profile.is_public.is_(True))
        .group_by(each.c.user_id)
        .having(wins + draws > 0)
        .subquery()
    )
