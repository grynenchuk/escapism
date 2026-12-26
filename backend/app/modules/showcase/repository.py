"""Every query about what the home page puts forward."""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import (
    ColumnElement,
    Float,
    Select,
    String,
    cast,
    delete,
    distinct,
    func,
    literal,
    or_,
    select,
    text,
    union_all,
)
from sqlalchemy.engine import Row
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.publications.models import Work, WorkLike, WorkRepost, WorkSave
from app.modules.publications.visibility import public_work_filter
from app.modules.showcase.models import MarkKind, PickKind, ShowcaseMark, ShowcasePick
from app.modules.social.models import Post
from app.modules.social.visibility import is_published
from app.modules.users.models import Profile, User, UserStatus

# What each act says about a work. A person's strongest act is their one vote.
WEIGHTS = {"like": 1.0, "comment": 2.0, "save": 3.0, "repost": 3.0}
# For all time, as for a week.
TOP_FULL_VOTES = 10


@dataclass(frozen=True)
class Bar:
    """What a work needs to be put forward."""

    people: int
    # Of them, those who did more than like: commented, saved or reposted.
    deep: int
    words: int = 20
    # An account younger than this has no vote yet, so new ones cannot be made to push a work up.
    voter_age: timedelta = timedelta(days=3)


@dataclass(frozen=True)
class Window:
    """Whose votes count for a period, and which works stand for it."""

    since: datetime
    until: datetime
    published_since: datetime
    # A person who responds to more works than this in the window has a lighter vote for each.
    full_votes: int


class ShowcaseRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def lock(self) -> None:
        """Everything that decides or changes a pick happens one at a time, until the transaction ends."""
        await self.session.execute(text("select pg_advisory_xact_lock(hashtextextended('showcase', 0))"))

    # Picks

    async def pick(self, kind: PickKind, starts: date) -> ShowcasePick | None:
        return await self.session.get(ShowcasePick, (kind.value, starts), populate_existing=True)

    async def pick_of_work(self, kind: PickKind, work_id: uuid.UUID) -> ShowcasePick | None:
        query = select(ShowcasePick).where(ShowcasePick.kind == kind, ShowcasePick.work_id == work_id)
        return (await self.session.scalars(query)).first()

    async def from_on(self, kind: PickKind, starts: date) -> Sequence[ShowcasePick]:
        """The picks of this period and of the later ones."""
        query = (
            select(ShowcasePick)
            .where(ShowcasePick.kind == kind, ShowcasePick.starts >= starts)
            .order_by(ShowcasePick.starts)
        )
        return (await self.session.scalars(query)).all()

    async def before(
        self, kind: PickKind, starts: date, limit: int, offset: int
    ) -> tuple[Sequence[ShowcasePick], int]:
        where = (ShowcasePick.kind == kind, ShowcasePick.starts < starts)
        total = await self.session.scalar(select(func.count()).select_from(ShowcasePick).where(*where))
        query = (
            select(ShowcasePick)
            .where(*where)
            .order_by(ShowcasePick.starts.desc())
            .limit(limit)
            .offset(offset)
        )
        return (await self.session.scalars(query)).all(), total or 0

    async def add(self, row: ShowcasePick | ShowcaseMark) -> None:
        self.session.add(row)
        await self.session.flush()

    async def remove(self, row: ShowcasePick | ShowcaseMark) -> None:
        await self.session.delete(row)
        await self.session.flush()

    # Votes

    def _acts(self, window: Window | None, voter_age: timedelta) -> Any:
        """Who did what to which work. The author's own acts and closed accounts do not count."""

        def within(at: Any) -> list[ColumnElement[bool]]:
            return [at >= window.since, at < window.until] if window else []

        def acts(name: str, work_id: Any, user_id: Any, at: Any) -> Select[Any]:
            return (
                select(
                    work_id.label("work_id"),
                    user_id.label("user_id"),
                    literal(name, String).label("act"),
                    literal(WEIGHTS[name], Float).label("weight"),
                )
                .join(Work, Work.id == work_id)
                .join(User, User.id == user_id)
                .where(
                    user_id != Work.author_id,
                    User.status == UserStatus.ACTIVE,
                    User.created_at <= (window.until if window else datetime.now(UTC)) - voter_age,
                    *within(at),
                )
            )

        return union_all(
            acts("like", WorkLike.work_id, WorkLike.user_id, WorkLike.created_at),
            acts("save", WorkSave.work_id, WorkSave.user_id, WorkSave.created_at),
            acts("repost", WorkRepost.work_id, WorkRepost.user_id, WorkRepost.created_at),
            acts("comment", Post.work_id, Post.user_id, Post.published_at).where(is_published()),
        ).subquery()

    def _totals(self, window: Window | None, full_votes: int, voter_age: timedelta) -> Any:
        """Each work's score in the window, or for all time without one: one vote per person, their
        strongest act, lighter for someone who responds to more than `full_votes` works."""
        acts = self._acts(window, voter_age)
        voters = (
            select(acts.c.user_id, func.count(distinct(acts.c.work_id)).label("works"))
            .group_by(acts.c.user_id)
            .subquery()
        )

        def did(name: str) -> Any:
            return func.coalesce(func.bool_or(acts.c.act == name), False).label(name)

        votes = (
            select(
                acts.c.work_id,
                acts.c.user_id,
                func.max(acts.c.weight).label("weight"),
                *(did(name) for name in WEIGHTS),
            )
            .group_by(acts.c.work_id, acts.c.user_id)
            .subquery()
        )
        share = func.least(1.0, func.sqrt(cast(full_votes, Float) / voters.c.works))
        totals = (
            select(
                votes.c.work_id,
                func.count().label("people"),
                func.sum(votes.c.weight * share).label("score"),
                func.count().filter(votes.c.weight > WEIGHTS["like"]).label("deep"),
                func.count().filter(votes.c.like).label("likes"),
                func.count().filter(votes.c.comment).label("comments"),
                func.count().filter(votes.c.save).label("saves"),
                func.count().filter(votes.c.repost).label("reposts"),
            )
            .join(voters, voters.c.user_id == votes.c.user_id)
            .group_by(votes.c.work_id)
            .subquery()
        )
        return totals

    async def top(self, bar: Bar, limit: int) -> Sequence[Row[Any]]:
        """The public works readers have responded to most, for all time."""
        totals = self._totals(None, TOP_FULL_VOTES, bar.voter_age)
        query = (
            select(
                Work.id,
                totals.c.likes,
                func.coalesce(ShowcaseMark.kind == MarkKind.CHOSEN, False).label("chosen"),
            )
            .join(totals, totals.c.work_id == Work.id)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .outerjoin(ShowcaseMark, ShowcaseMark.work_id == Work.id)
            .where(
                public_work_filter(),
                func.coalesce(ShowcaseMark.kind, "") != MarkKind.EXCLUDED,
                totals.c.people >= bar.people,
                totals.c.deep >= bar.deep,
                Work.word_count >= bar.words,
            )
            .order_by(totals.c.score.desc(), totals.c.people.desc(), Work.published_at, Work.id)
            .limit(limit)
        )
        return (await self.session.execute(query)).all()

    async def standings(
        self,
        kind: PickKind,
        starts: date,
        window: Window,
        rest: tuple[date, date] | None,
        *,
        bar: Bar,
        eligible: bool,
        limit: int,
    ) -> Sequence[Row[Any]]:
        """The works that may win the period, the best first. `rest`: an author with a pick between these
        two days gives way to others."""
        totals = self._totals(window, window.full_votes, bar.voter_age)
        other = (ShowcasePick.kind == kind, ShowcasePick.starts != starts, ShowcasePick.work_id.is_not(None))
        query = (
            select(
                Work.id,
                Work.title,
                Work.published_at,
                Profile.alias.label("author"),
                totals.c.people,
                totals.c.score,
                totals.c.likes,
                totals.c.comments,
                totals.c.saves,
                totals.c.reposts,
                totals.c.deep,
                Work.word_count,
            )
            .join(totals, totals.c.work_id == Work.id)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(
                public_work_filter(),
                totals.c.people >= (bar.people if eligible else 1),
                totals.c.deep >= (bar.deep if eligible else 0),
                Work.word_count >= (bar.words if eligible else 0),
                Work.published_at >= window.published_since,
                Work.published_at < window.until,
                Work.id.not_in(select(ShowcaseMark.work_id).where(ShowcaseMark.kind == MarkKind.EXCLUDED)),
                Work.id.not_in(select(ShowcasePick.work_id).where(*other)),
            )
            .order_by(totals.c.score.desc(), totals.c.people.desc(), Work.published_at, Work.id)
            .limit(limit)
        )
        if rest:
            winner = Work.__table__.alias("winner")
            resting = (
                select(winner.c.author_id)
                .join(ShowcasePick, ShowcasePick.work_id == winner.c.id)
                .where(*other, ShowcasePick.starts > rest[0], ShowcasePick.starts < rest[1])
            )
            query = query.where(Work.author_id.not_in(resting))
        return (await self.session.execute(query)).all()

    async def recognised(
        self, min_likes: int, day: date, without: Sequence[uuid.UUID], limit: int
    ) -> Sequence[Row[Any]]:
        """Works many people liked or the editors chose, a different few every day."""
        likes = (
            select(WorkLike.work_id, func.count().label("likes"))
            .join(Work, Work.id == WorkLike.work_id)
            .join(User, User.id == WorkLike.user_id)
            .where(WorkLike.user_id != Work.author_id, User.status == UserStatus.ACTIVE)
            .group_by(WorkLike.work_id)
            .subquery()
        )
        count = func.coalesce(likes.c.likes, 0)
        query = (
            select(
                Work.id,
                count.label("likes"),
                func.coalesce(ShowcaseMark.kind == MarkKind.CHOSEN, False).label("chosen"),
            )
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .outerjoin(likes, likes.c.work_id == Work.id)
            .outerjoin(ShowcaseMark, ShowcaseMark.work_id == Work.id)
            .where(
                public_work_filter(),
                Work.id.not_in(without),
                func.coalesce(ShowcaseMark.kind, "") != MarkKind.EXCLUDED,
                or_(ShowcaseMark.kind == MarkKind.CHOSEN, count >= min_likes),
            )
            .order_by(func.md5(func.concat(cast(Work.id, String), day.isoformat())))
            .limit(limit)
        )
        rows: Sequence[Row[Any]] = (await self.session.execute(query)).all()
        return rows

    # Works and marks

    async def public_work(self, work_id: uuid.UUID) -> tuple[Work, str] | None:
        """The work and its author's name, if anyone may read it."""
        found = (await self.session.execute(self._public().where(Work.id == work_id))).first()
        return (found[0], found[1]) if found else None

    async def public_ids(self, ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
        query = self._public().where(Work.id.in_(ids)).with_only_columns(Work.id)
        return set(await self.session.scalars(query))

    def _public(self) -> Select[Any]:
        return (
            select(Work, Profile.alias)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(public_work_filter())
        )

    async def title(self, work_id: uuid.UUID) -> str | None:
        found: str | None = await self.session.scalar(select(Work.title).where(Work.id == work_id))
        return found

    async def mark(self, work_id: uuid.UUID) -> ShowcaseMark | None:
        return await self.session.get(ShowcaseMark, work_id, populate_existing=True)

    async def marks(self, kind: MarkKind, limit: int) -> Sequence[Row[Any]]:
        query = (
            select(ShowcaseMark, Work.title, Profile.alias)
            .join(Work, Work.id == ShowcaseMark.work_id)
            .join(Profile, Profile.user_id == Work.author_id)
            .where(ShowcaseMark.kind == kind)
            .order_by(ShowcaseMark.created_at.desc(), ShowcaseMark.work_id)
            .limit(limit)
        )
        return (await self.session.execute(query)).all()

    async def drop_picks(self, work_id: uuid.UUID, kind: PickKind, starts: date) -> None:
        """Takes the work out of this period and the later ones. The past stays as it was."""
        await self.session.execute(
            delete(ShowcasePick).where(
                ShowcasePick.work_id == work_id, ShowcasePick.kind == kind, ShowcasePick.starts >= starts
            )
        )
