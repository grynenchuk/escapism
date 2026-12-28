"""The author of the week and the new voice, chosen by readers' likes and reposts.

As on the first Escapism: a like is a point and a repost three. The author of the week has the best result
for one work among those published last week; the new voice is the most noticed of those who joined within
the last thirty days. Each is chosen once in a lifetime, and keeps an award in their profile.

A scheduled task decides a week when it begins, and so does any read, so a late task loses nothing.
The auction is another thing: there a place is bought, here it is earned.
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.achievements.signals import touched
from app.modules.awards import service as awards
from app.modules.awards.models import AwardKind
from app.modules.publications.schemas import AuthorOut
from app.modules.spotlight.repository import LIKE, REPOST, SpotlightRepository
from app.modules.spotlight.schemas import MySpotlightOut, MyWeekWork, SpotlightOut, WeekAuthorOut
from app.modules.users.models import User
from app.modules.wallet.rewards import ZONE, today

WEEK = timedelta(days=7)
NEW_FOR = timedelta(days=30)


def _week() -> date:
    day = today()
    return day - timedelta(days=day.weekday())


def _midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, ZONE).astimezone(UTC)


async def _award(
    session: AsyncSession, user_id: uuid.UUID, kind: AwardKind, week: date, name: str, about: str
) -> None:
    await awards.give(
        session,
        None,
        user_id=user_id,
        dedupe_key=f"week:{kind}:{week}",
        kind=kind,
        title=f"{name} · {week:%d.%m.%Y}",
        description=about,
        issuer=awards.PLATFORM,
        # It is kept apart from what is won in contests.
        counts=False,
    )


async def decide(session: AsyncSession) -> None:
    """Chooses for the week that is running, once. Commits when there was something to do."""
    repository, week = SpotlightRepository(session), _week()
    if await repository.of(week):
        return
    since, until = _midnight(week - WEEK), _midnight(week)
    author = await repository.best_author(since, until)
    voice = await repository.new_voice(until - NEW_FOR, since, until, author)
    if await repository.add_once(week, author, voice):
        if author:
            about = "Твори цього автора читачі минулого тижня вподобали й поширювали найбільше."
            await _award(session, author, AwardKind.LAUREATE, week, "Автор тижня", about)
            await touched(session, author)
        if voice:
            about = "Найпомітніший серед авторів, які щойно приєдналися."
            await _award(session, voice, AwardKind.DISCOVERY, week, "Новий голос", about)
    await session.commit()


async def mine(session: AsyncSession, user: User) -> MySpotlightOut:
    """Where the person stands in the week that is running, counted as `decide` will count it."""
    await decide(session)
    repository, week = SpotlightRepository(session), _week()
    since, until = _midnight(week), _midnight(week + WEEK)
    rows = await repository.marks_on(user.id, since, until)
    works = [
        MyWeekWork(
            slug=slug, title=title, likes=likes, reposts=reposts, points=likes * LIKE + reposts * REPOST
        )
        for _, slug, title, published, likes, reposts in rows
        if published is not None and since <= published < until
    ]
    won_week, voice_won_week = await repository.won(user.id)
    return MySpotlightOut(
        week=week,
        decided_on=week + WEEK,
        like_points=LIKE,
        repost_points=REPOST,
        works=works,
        average=sum(work.points for work in works) / len(works) if works else 0,
        won_week=won_week,
        voice_eligible=user.created_at >= until - NEW_FOR,
        voice_points=sum(likes * LIKE + reposts * REPOST for *_, likes, reposts in rows),
        voice_won_week=voice_won_week,
    )


async def authors(session: AsyncSession) -> list[WeekAuthorOut]:
    await decide(session)
    found = await SpotlightRepository(session).authors()
    return [WeekAuthorOut(week=week, author=AuthorOut.of(profile)) for week, profile in found]


async def voices(session: AsyncSession) -> list[WeekAuthorOut]:
    await decide(session)
    found = await SpotlightRepository(session).voices()
    return [WeekAuthorOut(week=week, author=AuthorOut.of(profile)) for week, profile in found]


async def current(session: AsyncSession) -> SpotlightOut:
    await decide(session)
    repository, week = SpotlightRepository(session), _week()
    row = await repository.of(week)
    author = await repository.profile(row.author_id if row else None)
    voice = await repository.profile(row.voice_id if row else None)
    return SpotlightOut(
        week=week,
        author=AuthorOut.of(author) if author else None,
        voice=AuthorOut.of(voice) if voice else None,
    )
