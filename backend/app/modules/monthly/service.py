"""The events of the month. Tasks pay by themselves: there is nothing to claim and so nothing to miss.

What a person has done is counted when they look and by the job that counts their honours. In the first days
of a month the last one is counted too, for what was done in its final minutes.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from sqlalchemy import ColumnElement, Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.modules.achievements.models import AuthorDay, AuthorWork, LedgerState, WorkKind
from app.modules.analytics.models import ActivityDay
from app.modules.duels.models import DuelVote
from app.modules.monthly.plan import FINALE, NEEDED, THEMES
from app.modules.monthly.schemas import MonthlyOut, MonthTaskOut
from app.modules.publications.models import Work, WorkLike, WorkSave
from app.modules.social.models import NotificationKind, Post
from app.modules.social.notify import notify
from app.modules.social.visibility import is_published
from app.modules.users.models import User
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind, WalletTransaction
from app.modules.wallet.repository import WalletRepository
from app.modules.wallet.rewards import COMMENT_MIN_LENGTH, ZONE, today

TASK, WHOLE = "month", "month_all"
# Shorter than this is a stub, as for the honours; a miniature is still a poem.
MIN_WORDS, MINIATURE, STORY = 5, 30, 1_000
# How long the last month is still counted.
LATE = timedelta(days=3)


@dataclass(frozen=True)
class Period:
    first: date

    @property
    def next(self) -> date:
        return (self.first + timedelta(days=32)).replace(day=1)

    @property
    def code(self) -> str:
        return self.first.strftime("%Y-%m")

    @property
    def since(self) -> datetime:
        return _midnight(self.first)

    @property
    def until(self) -> datetime:
        return _midnight(self.next)


def _midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, ZONE).astimezone(UTC)


def current() -> Period:
    return Period(today().replace(day=1))


def _queries(me: uuid.UUID, period: Period) -> dict[str, Select[Any]]:
    count = func.count()
    answered = aliased(Post)

    def within(at: Any) -> tuple[ColumnElement[bool], ColumnElement[bool]]:
        return at >= period.since, at < period.until

    def works(what: Any, *more: ColumnElement[bool], least: int = MIN_WORDS) -> Select[Any]:
        # The ledger remembers the first publication, so publishing again counts for nothing.
        return select(what).where(
            AuthorWork.user_id == me,
            AuthorWork.state == LedgerState.PUBLISHED,
            AuthorWork.words >= least,
            *within(AuthorWork.first_published_at),
            *more,
        )

    def marks(mark: type[WorkLike] | type[WorkSave]) -> Select[Any]:
        joined = select(count).select_from(mark).join(Work, Work.id == mark.work_id)
        return joined.where(mark.user_id == me, Work.author_id != me, *within(mark.created_at))

    def said() -> tuple[ColumnElement[bool], ...]:
        return (
            Post.user_id == me,
            is_published(),
            func.char_length(Post.body) >= COMMENT_MIN_LENGTH,
            *within(Post.published_at),
        )

    def days(table: type[AuthorDay] | type[ActivityDay]) -> Select[Any]:
        return select(count).where(table.user_id == me, table.day >= period.first, table.day < period.next)

    poem, prose = AuthorWork.kind == WorkKind.POETRY, AuthorWork.kind == WorkKind.PROSE
    reviews = Work.author_id != me
    return {
        "works": works(count),
        "poems": works(count, poem),
        "prose": works(count, prose),
        "stories": works(count, prose, least=STORY),
        "miniatures": works(count, poem, AuthorWork.words <= MINIATURE),
        "words": works(func.sum(AuthorWork.words)),
        "writing_days": days(AuthorDay),
        "visits": days(ActivityDay),
        "reviewed": select(func.count(func.distinct(Post.work_id)))
        .join(Work, Work.id == Post.work_id)
        .where(*said(), reviews),
        "authors": select(func.count(func.distinct(Work.author_id)))
        .select_from(Post)
        .join(Work, Work.id == Post.work_id)
        .where(*said(), reviews),
        "replies": select(count)
        .select_from(Post)
        .join(answered, answered.id == Post.parent_id)
        .where(*said(), answered.user_id != me),
        "likes": marks(WorkLike),
        "saves": marks(WorkSave),
        "votes": select(count).where(DuelVote.voter_id == me, *within(DuelVote.created_at)),
        "letters": select(count).where(
            WalletTransaction.user_id == me,
            WalletTransaction.reason == "letter",
            *within(WalletTransaction.created_at),
        ),
    }


async def measure(session: AsyncSession, user_id: uuid.UUID, period: Period) -> dict[str, int]:
    """Only what this month's tasks ask about."""
    wanted = {task.counts for task in THEMES[period.first.month].tasks}
    queries = {name: query for name, query in _queries(user_id, period).items() if name in wanted}
    row = (await session.execute(select(*(query.scalar_subquery() for query in queries.values())))).one()
    return {name: int(value or 0) for name, value in zip(queries, row, strict=True)}


async def _settle(session: AsyncSession, user_id: uuid.UUID, period: Period) -> MonthlyOut:
    theme = THEMES[period.first.month]
    counted = await measure(session, user_id, period)
    repository = WalletRepository(session)
    prefix = f"{TASK}:{period.code}:"
    paid = {
        key.removeprefix(prefix) for key in await repository.keys_of(user_id, TASK) if key.startswith(prefix)
    }
    for task in theme.tasks:
        if task.code not in paid and counted[task.counts] >= task.goal:
            await wallet.apply(
                session, user_id, task.amount, TransactionKind.REWARD, TASK, prefix + task.code,
                f"Подія місяця: {task.title}",
            )  # fmt: skip
            paid.add(task.code)
    wholes = set(await repository.keys_of(user_id, WHOLE))
    whole = f"{WHOLE}:{period.code}"
    if len(paid) >= NEEDED and whole not in wholes:
        _, fresh = await wallet.apply(
            session, user_id, FINALE, TransactionKind.REWARD, WHOLE, whole, f"Місяць пройдено: {theme.title}"
        )
        wholes.add(whole)
        if fresh:
            await notify(
                session,
                [user_id],
                None,
                NotificationKind.SPARKS_ADJUSTED,
                group=whole,
                subject=f"місяць «{theme.title}» пройдено, +{FINALE}",
                link="/rewards",
            )
    return MonthlyOut(
        month=period.code,
        title=theme.title,
        lead=theme.lead,
        tasks=[
            MonthTaskOut(
                code=task.code,
                title=task.title,
                hint=task.hint,
                goal=task.goal,
                progress=task.goal if task.code in paid else min(counted[task.counts], task.goal),
                amount=task.amount,
                paid=task.code in paid,
            )
            for task in theme.tasks
        ],
        done=len(paid),
        needed=NEEDED,
        finale=FINALE,
        finale_paid=whole in wholes,
        ends_at=period.until,
        days_left=(period.next - today()).days,
        completed=len(wholes),
    )


async def settle(session: AsyncSession, user_id: uuid.UUID) -> MonthlyOut:
    """Pays for whatever is done and not yet paid. Safe to repeat. The caller commits."""
    # First, so that two counts at once cannot both see a task unpaid.
    await wallet.hold(session, user_id)
    period = current()
    if today() - period.first < LATE:
        await _settle(session, user_id, Period((period.first - timedelta(days=1)).replace(day=1)))
    return await _settle(session, user_id, period)


async def mine(session: AsyncSession, user: User) -> MonthlyOut:
    found = await settle(session, user.id)
    await session.commit()
    return found
