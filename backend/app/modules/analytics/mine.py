"""An author's own numbers: what happened to their works and page over a period. Nobody else's."""

import uuid
from datetime import date
from typing import Any

from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.analytics.models import WorkView
from app.modules.analytics.period import Bucket, Period, bucket_of
from app.modules.analytics.repository import LIVE_WORK, shown_post, within
from app.modules.follows.models import Follow
from app.modules.publications.models import Work, WorkLike, WorkSave
from app.modules.social.models import Post
from app.modules.users.models import User

# The most works listed: the busiest of the period come first.
WORKS_SHOWN = 100


class MyCounts(BaseModel):
    views: int = 0
    likes: int = 0
    saves: int = 0
    comments: int = 0
    followers: int = 0


class MyPoint(MyCounts):
    date: date


class MyWorkNumbers(BaseModel):
    slug: str
    title: str
    views: int
    likes: int
    saves: int
    comments: int


class MyStatistics(BaseModel):
    start: date
    end: date
    bucket: Bucket
    totals: MyCounts
    # The same number of days right before, to compare with.
    previous: MyCounts
    series: list[MyPoint]
    works: list[MyWorkNumbers]


def _measures(author_id: uuid.UUID) -> dict[str, tuple[Any, Any, tuple[Any, ...], bool]]:
    """For each number: its moment, the work it belongs to, which rows count, and whether it is a day."""
    mine = (Work.author_id == author_id, LIVE_WORK)
    return {
        # An author looking at their own text is not their reader.
        "views": (
            WorkView.day,
            WorkView.work_id,
            (*mine, WorkView.user_id.is_distinct_from(author_id)),
            True,
        ),
        "likes": (WorkLike.created_at, WorkLike.work_id, (*mine, WorkLike.user_id != author_id), False),
        "saves": (WorkSave.created_at, WorkSave.work_id, (*mine, WorkSave.user_id != author_id), False),
        "comments": (
            Post.published_at,
            Post.work_id,
            (*mine, shown_post(), Post.user_id != author_id),
            False,
        ),
    }


async def statistics(session: AsyncSession, user: User, period: Period) -> MyStatistics:
    totals, previous = MyCounts(), MyCounts()
    points = {step: MyPoint(date=step) for step in period.steps()}
    by_work: dict[uuid.UUID, dict[str, int]] = {}

    def add(key: str, day: date, count: int) -> None:
        point = points[bucket_of(day, period.bucket)]
        setattr(point, key, getattr(point, key) + count)
        setattr(totals, key, getattr(totals, key) + count)

    for key, (at, work_id, where, by_day) in _measures(user.id).items():
        day = at if by_day else func.date(func.timezone("Europe/Kyiv", at))
        rows = await session.execute(
            select(work_id, day, func.count())
            .join(Work, Work.id == work_id)
            .where(*where, within(at, period, by_day))
            .group_by(work_id, day)
        )
        for found, on, count in rows.all():
            add(key, on, count)
            numbers = by_work.setdefault(found, {})
            numbers[key] = numbers.get(key, 0) + count
        before = await session.scalar(
            select(func.count())
            .select_from(at.class_)
            .join(Work, Work.id == work_id)
            .where(*where, within(at, period.previous, by_day))
        )
        setattr(previous, key, before or 0)

    followed = func.date(func.timezone("Europe/Kyiv", Follow.created_at))
    rows = await session.execute(
        select(followed, func.count())
        .where(Follow.author_id == user.id, within(Follow.created_at, period))
        .group_by(followed)
    )
    for on, count in rows.all():
        add("followers", on, count)
    previous.followers = (
        await session.scalar(
            select(func.count())
            .select_from(Follow)
            .where(Follow.author_id == user.id, within(Follow.created_at, period.previous))
        )
        or 0
    )

    listed = await session.execute(
        select(Work.id, Work.slug, Work.title)
        .where(Work.author_id == user.id, LIVE_WORK)
        .order_by(Work.published_at.desc())
    )
    works = [
        MyWorkNumbers(
            slug=slug,
            title=title,
            **{key: by_work.get(found, {}).get(key, 0) for key in ("views", "likes", "saves", "comments")},
        )
        for found, slug, title in listed.all()
    ]
    works.sort(key=lambda work: (work.views, work.likes, work.comments), reverse=True)
    return MyStatistics(
        start=period.start,
        end=period.end,
        bucket=period.bucket,
        totals=totals,
        previous=previous,
        series=list(points.values()),
        works=works[:WORKS_SHOWN],
    )
