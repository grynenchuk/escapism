import uuid
from datetime import date, datetime

from sqlalchemy import Float, Select, Subquery, cast, func, literal, select, union_all
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.publications.models import Work, WorkLike, WorkRepost
from app.modules.publications.visibility import public_work_filter
from app.modules.spotlight.models import WeekSpotlight
from app.modules.users.models import Profile, User, UserStatus

LIKE, REPOST = 1, 3


def _works() -> Select[tuple[uuid.UUID, uuid.UUID]]:
    """What the public may read, with its author."""
    return (
        select(Work.id, Work.author_id)
        .join(Profile, Profile.user_id == Work.author_id)
        .join(User, User.id == Work.author_id)
        .where(public_work_filter())
    )


def _scores(works: Subquery, since: datetime, until: datetime) -> Subquery:
    """What other people gave these works in that time, for each author."""
    marks = union_all(
        *(
            select(works.c.author_id, literal(points).label("points"))
            .join(mark, mark.work_id == works.c.id)
            .where(
                mark.user_id != works.c.author_id,
                mark.created_at >= since,
                mark.created_at < until,
            )
            for mark, points in ((WorkLike, LIKE), (WorkRepost, REPOST))
        )
    ).subquery()
    return (
        select(marks.c.author_id, func.sum(marks.c.points).label("score"), func.count().label("marks"))
        .group_by(marks.c.author_id)
        .subquery()
    )


class SpotlightRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def of(self, week: date) -> WeekSpotlight | None:
        return await self.session.get(WeekSpotlight, week)

    async def add_once(self, week: date, author_id: uuid.UUID | None, voice_id: uuid.UUID | None) -> bool:
        """False when somebody has decided this week already."""
        result = await self.session.execute(
            insert(WeekSpotlight)
            .values(week=week, author_id=author_id, voice_id=voice_id)
            .on_conflict_do_nothing()
            .returning(WeekSpotlight.week)
        )
        return result.first() is not None

    async def best_author(self, since: datetime, until: datetime) -> uuid.UUID | None:
        """By what the works published in that time got in it, for one work on average, so that many weak
        works do not beat a strong one. Nobody is chosen twice."""
        works = _works().where(Work.published_at >= since, Work.published_at < until).subquery()
        written = select(works.c.author_id, func.count().label("n")).group_by(works.c.author_id).subquery()
        scores = _scores(works, since, until)
        before = select(WeekSpotlight.author_id).where(WeekSpotlight.author_id.is_not(None))
        found: uuid.UUID | None = await self.session.scalar(
            select(scores.c.author_id)
            .join(written, written.c.author_id == scores.c.author_id)
            .join(User, User.id == scores.c.author_id)
            .where(scores.c.author_id.not_in(before))
            .order_by(
                (cast(scores.c.score, Float) / written.c.n).desc(),
                scores.c.marks.desc(),
                User.created_at,
                User.id,
            )
            .limit(1)
        )
        return found

    async def new_voice(
        self, joined_since: datetime, since: datetime, until: datetime, besides: uuid.UUID | None
    ) -> uuid.UUID | None:
        """The one most noticed among those who came lately. Nobody is chosen twice."""
        scores = _scores(_works().subquery(), since, until)
        before = select(WeekSpotlight.voice_id).where(WeekSpotlight.voice_id.is_not(None))
        query = (
            select(scores.c.author_id)
            .join(User, User.id == scores.c.author_id)
            .where(User.created_at >= joined_since, scores.c.author_id.not_in(before))
            .order_by(scores.c.score.desc(), scores.c.marks.desc(), User.created_at.desc(), User.id)
            .limit(1)
        )
        if besides is not None:
            query = query.where(scores.c.author_id != besides)
        found: uuid.UUID | None = await self.session.scalar(query)
        return found

    async def marks_on(
        self, author_id: uuid.UUID, since: datetime, until: datetime
    ) -> list[tuple[uuid.UUID, str, str, datetime | None, int, int]]:
        """Each public work of one author with what other people gave it in that time: likes, reposts."""
        counts = [
            select(func.count())
            .where(
                mark.work_id == Work.id,
                mark.user_id != author_id,
                mark.created_at >= since,
                mark.created_at < until,
            )
            .scalar_subquery()
            for mark in (WorkLike, WorkRepost)
        ]
        query = (
            select(Work.id, Work.slug, Work.title, Work.published_at, *counts)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(public_work_filter(), Work.author_id == author_id)
            .order_by(Work.published_at.desc())
        )
        return [tuple(row) for row in (await self.session.execute(query)).all()]

    async def won(self, user_id: uuid.UUID) -> tuple[date | None, date | None]:
        """The weeks this person was the author of the week and the new voice."""
        author = await self.session.scalar(
            select(WeekSpotlight.week).where(WeekSpotlight.author_id == user_id)
        )
        voice = await self.session.scalar(select(WeekSpotlight.week).where(WeekSpotlight.voice_id == user_id))
        return author, voice

    async def authors(self) -> list[tuple[date, Profile]]:
        """Everyone who has been the author of the week, the latest first, while the public may see them."""
        query = (
            select(WeekSpotlight.week, Profile)
            .join(Profile, Profile.user_id == WeekSpotlight.author_id)
            .join(User, User.id == Profile.user_id)
            .where(Profile.is_public.is_(True), User.status == UserStatus.ACTIVE)
            .order_by(WeekSpotlight.week.desc())
        )
        return [(week, profile) for week, profile in (await self.session.execute(query)).all()]

    async def profile(self, user_id: uuid.UUID | None) -> Profile | None:
        """Only while the public may see it."""
        if user_id is None:
            return None
        found: Profile | None = await self.session.scalar(
            select(Profile)
            .join(User, User.id == Profile.user_id)
            .where(Profile.user_id == user_id, Profile.is_public.is_(True), User.status == UserStatus.ACTIVE)
        )
        return found

    async def voices(self) -> list[tuple[date, Profile]]:
        """Everyone who has been the new voice, the latest first, while the public may see them."""
        query = (
            select(WeekSpotlight.week, Profile)
            .join(Profile, Profile.user_id == WeekSpotlight.voice_id)
            .join(User, User.id == Profile.user_id)
            .where(Profile.is_public.is_(True), User.status == UserStatus.ACTIVE)
            .order_by(WeekSpotlight.week.desc())
        )
        return [(week, profile) for week, profile in (await self.session.execute(query)).all()]
