"""The work of the day, the work of the week and the recognised works.

Readers decide, by the acts of a window that has already closed, so the result does not move during the day.
Each person has one vote per work, their strongest act; someone who responds to everything has a lighter one;
an author's own acts count for nothing. Sparks buy nothing here: paid places are `premium` and `auction`.
An editor may replace any choice, and must say why.

A period is decided at midnight in Kyiv by a scheduled task, and again on any read, so a late task loses
nothing.
"""

import uuid
from collections.abc import Sequence
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import Page
from app.core.errors import Conflict, Invalid, NotFound
from app.modules.audit import service as audit
from app.modules.publications import service as publications
from app.modules.showcase.models import MarkKind, PickKind, PickSource, ShowcaseMark, ShowcasePick
from app.modules.showcase.repository import Bar, ShowcaseRepository, Window
from app.modules.showcase.schemas import (
    Candidate,
    MarkOut,
    PickOut,
    RecognisedWork,
    SetMark,
    SetPick,
    ShowcaseAdmin,
    ShowcaseOut,
    WinnerOut,
    WorkMarkOut,
)
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require
from app.modules.wallet.rewards import ZONE, today

# Less than this decides nothing.
BARS = {PickKind.DAY: Bar(people=7, deep=2), PickKind.WEEK: Bar(people=12, deep=4)}
TOP_BAR = Bar(people=20, deep=6)
# A work this many people liked is recognised.
MIN_LIKES = 15
SHOWN_RECOGNISED = 6
SHOWN_TOP = 6
# How far back the public list of winners reaches.
WINNERS = 200
CANDIDATES = 10
MARKS = 100
# How far ahead an editor may choose.
AHEAD = timedelta(days=60)
# An author is of the day at most once in this time.
REST = timedelta(days=7)


def current(kind: PickKind) -> date:
    day = today()
    return day if kind is PickKind.DAY else day - timedelta(days=day.weekday())


def _midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, ZONE).astimezone(UTC)


def window(kind: PickKind, starts: date) -> Window:
    """A day is decided by the three days before it, among works of the last week; a week by the week
    before it, among works of the last three."""
    acts, age, votes = (3, 7, 5) if kind is PickKind.DAY else (7, 21, 10)
    return Window(
        since=_midnight(starts - timedelta(days=acts)),
        until=_midnight(starts),
        published_since=_midnight(starts - timedelta(days=age)),
        full_votes=votes,
    )


async def _standings(
    repository: ShowcaseRepository, kind: PickKind, starts: date, *, eligible: bool, limit: int
) -> list[Candidate]:
    bar = BARS[kind]
    rest = (starts - REST, starts + REST) if kind is PickKind.DAY else None
    rows = await repository.standings(
        kind, starts, window(kind, starts), rest, bar=bar, eligible=eligible, limit=limit
    )
    return [
        Candidate(
            work_id=row.id,
            title=row.title,
            author=row.author,
            published_at=row.published_at,
            people=row.people,
            likes=row.likes,
            comments=row.comments,
            saves=row.saves,
            reposts=row.reposts,
            score=round(row.score, 1),
            enough=row.people >= bar.people and row.deep >= bar.deep and row.word_count >= bar.words,
        )
        for row in rows
    ]


async def _decide(repository: ShowcaseRepository, kind: PickKind) -> ShowcasePick:
    """The pick of the running period, made now if there is none. The caller holds the lock and commits."""
    starts = current(kind)
    if done := await repository.pick(kind, starts):
        return done
    row = ShowcasePick(kind=kind, starts=starts, source=PickSource.READERS)
    for best in await _standings(repository, kind, starts, eligible=True, limit=1):
        row.work_id, row.work_title, row.author = best.work_id, best.title, best.author
        row.people, row.score = best.people, best.score
        row.likes, row.comments = best.likes, best.comments
        row.saves, row.reposts = best.saves, best.reposts
    await repository.add(row)
    return row


async def decide_due(session: AsyncSession) -> tuple[ShowcasePick, ShowcasePick]:
    """The picks of today and of this week. Commits when it had to make one."""
    repository = ShowcaseRepository(session)
    day = await repository.pick(PickKind.DAY, current(PickKind.DAY))
    week = await repository.pick(PickKind.WEEK, current(PickKind.WEEK))
    if day and week:
        return day, week
    await repository.lock()
    day, week = await _decide(repository, PickKind.DAY), await _decide(repository, PickKind.WEEK)
    await session.commit()
    return day, week


async def shown(session: AsyncSession) -> ShowcaseOut:
    """For everyone. What stopped being public since is silently left out."""
    day, week = await decide_due(session)
    picked = [row.work_id for row in (day, week) if row.work_id]
    repository = ShowcaseRepository(session)
    recognised = await repository.recognised(MIN_LIKES, today(), picked, SHOWN_RECOGNISED)
    top = await repository.top(TOP_BAR, SHOWN_TOP)
    ids = list(dict.fromkeys([*picked, *(row.id for row in recognised), *(row.id for row in top)]))
    cards = {card.id: card for card in await publications.public_cards(session, ids)}
    return ShowcaseOut(
        day=cards.get(day.work_id) if day.work_id else None,
        week=cards.get(week.work_id) if week.work_id else None,
        recognised=[
            RecognisedWork(work=cards[row.id], likes=row.likes, chosen=row.chosen)
            for row in recognised
            if row.id in cards
        ],
        top=[
            RecognisedWork(work=cards[row.id], likes=row.likes, chosen=row.chosen)
            for row in top
            if row.id in cards
        ],
    )


async def winners(session: AsyncSession, kind: PickKind) -> list[WinnerOut]:
    """Every work of the day or of the week so far, the latest first, while readers can open it."""
    await decide_due(session)
    repository = ShowcaseRepository(session)
    rows, _ = await repository.before(kind, current(kind) + timedelta(days=1), WINNERS, 0)
    ids = list(dict.fromkeys(row.work_id for row in rows if row.work_id))
    cards = {card.id: card for card in await publications.public_cards(session, ids)}
    return [WinnerOut(starts=row.starts, work=cards[row.work_id]) for row in rows if row.work_id in cards]


# Administration


async def _picks(repository: ShowcaseRepository, rows: Sequence[ShowcasePick]) -> list[PickOut]:
    visible = await repository.public_ids([row.work_id for row in rows if row.work_id])
    return [PickOut.of(row, visible) for row in rows]


async def overview(session: AsyncSession, actor: User) -> ShowcaseAdmin:
    require(permissions_of(actor), Permission.WORK_FEATURE)
    now = await decide_due(session)
    repository = ShowcaseRepository(session)
    later = [
        row
        for kind in PickKind
        for row in await repository.from_on(kind, current(kind))
        if row.starts > current(kind)
    ]
    day, week, *upcoming = await _picks(repository, [*now, *sorted(later, key=lambda row: row.starts)])
    marks = {kind: [MarkOut.of(*row) for row in await repository.marks(kind, MARKS)] for kind in MarkKind}
    return ShowcaseAdmin(
        day=day,
        week=week,
        upcoming=upcoming,
        chosen=marks[MarkKind.CHOSEN],
        excluded=marks[MarkKind.EXCLUDED],
        min_people=BARS[PickKind.DAY].people,
        min_people_week=BARS[PickKind.WEEK].people,
        min_likes=MIN_LIKES,
    )


async def candidates(session: AsyncSession, actor: User, kind: PickKind, starts: date) -> list[Candidate]:
    """Who leads for a period; for one that has not begun, by the votes given so far."""
    require(permissions_of(actor), Permission.WORK_FEATURE)
    _check(kind, starts)
    return await _standings(ShowcaseRepository(session), kind, starts, eligible=False, limit=CANDIDATES)


async def history(
    session: AsyncSession, actor: User, kind: PickKind, limit: int, offset: int
) -> Page[PickOut]:
    require(permissions_of(actor), Permission.WORK_FEATURE)
    repository = ShowcaseRepository(session)
    rows, total = await repository.before(kind, current(kind), limit, offset)
    return Page(items=await _picks(repository, rows), total=total)


def _check(kind: PickKind, starts: date) -> None:
    if kind is PickKind.WEEK and starts.weekday():
        raise Invalid("Тиждень починається з понеділка.", "not_monday")
    if starts < current(kind):
        raise Conflict("Минулі дні й тижні вже не змінити.", "past_period")
    if starts > today() + AHEAD:
        raise Invalid("Обрати наперед можна щонайбільше на 60 днів.", "too_far")


async def set_pick(session: AsyncSession, actor: User, kind: PickKind, starts: date, body: SetPick) -> None:
    """An editor's choice for this period or a later one, instead of whatever was there."""
    require(permissions_of(actor), Permission.WORK_FEATURE)
    _check(kind, starts)
    repository = ShowcaseRepository(session)
    await repository.lock()
    found = await repository.public_work(body.work_id)
    if found is None:
        raise NotFound("Твір не знайдено серед опублікованих.")
    work, author = found
    mark = await repository.mark(work.id)
    if mark and mark.kind == MarkKind.EXCLUDED:
        raise Conflict("Цей твір виключено з добірок. Спершу зніми виключення.", "excluded")
    same = await repository.pick_of_work(kind, work.id)
    if same and same.starts != starts:
        raise Conflict(f"Цей твір уже обрано на {same.starts:%d.%m.%Y}.", "already_picked")
    before = await repository.pick(kind, starts)
    replaced = before.work_title if before else ""
    if before:
        await repository.remove(before)
    await repository.add(
        ShowcasePick(
            kind=kind,
            starts=starts,
            work_id=work.id,
            work_title=work.title,
            author=author,
            source=PickSource.EDITOR,
            chosen_by=actor.id,
            reason=body.reason,
        )
    )
    details = {"kind": kind.value, "starts": starts.isoformat(), "instead_of": replaced}
    audit.record(session, actor, "showcase.pick", "work", work.id, work.title, reason=body.reason, **details)
    await session.commit()


async def reset_pick(session: AsyncSession, actor: User, kind: PickKind, starts: date) -> None:
    """Gives the choice back to the readers: the running period is decided again at once."""
    require(permissions_of(actor), Permission.WORK_FEATURE)
    _check(kind, starts)
    repository = ShowcaseRepository(session)
    await repository.lock()
    row = await repository.pick(kind, starts)
    if row is None:
        raise NotFound("На цю дату нічого не обрано.")
    audit.record(
        session,
        actor,
        "showcase.reset",
        "work",
        row.work_id or "",
        row.work_title,
        kind=kind.value,
        starts=starts.isoformat(),
    )
    await repository.remove(row)
    if starts == current(kind):
        await _decide(repository, kind)
    await session.commit()


async def mark_of(session: AsyncSession, actor: User, work_id: uuid.UUID) -> WorkMarkOut:
    require(permissions_of(actor), Permission.WORK_FEATURE)
    row = await ShowcaseRepository(session).mark(work_id)
    return WorkMarkOut(kind=MarkKind(row.kind) if row else None, reason=row.reason if row else "")


async def set_mark(session: AsyncSession, actor: User, work_id: uuid.UUID, body: SetMark) -> None:
    require(permissions_of(actor), Permission.WORK_FEATURE)
    repository = ShowcaseRepository(session)
    await repository.lock()
    found = await repository.public_work(work_id)
    if found is None:
        raise NotFound("Твір не знайдено серед опублікованих.")
    work, _ = found
    row = await repository.mark(work.id)
    if row is None:
        await repository.add(
            ShowcaseMark(work_id=work.id, kind=body.kind, reason=body.reason, marked_by=actor.id)
        )
    else:
        row.kind, row.reason, row.marked_by = body.kind, body.reason, actor.id
        await session.flush()
    if body.kind is MarkKind.EXCLUDED:
        for kind in PickKind:
            await repository.drop_picks(work.id, kind, current(kind))
            await _decide(repository, kind)
    action = "showcase.exclude" if body.kind is MarkKind.EXCLUDED else "showcase.choose"
    audit.record(session, actor, action, "work", work.id, work.title, reason=body.reason)
    await session.commit()


async def clear_mark(session: AsyncSession, actor: User, work_id: uuid.UUID) -> None:
    require(permissions_of(actor), Permission.WORK_FEATURE)
    repository = ShowcaseRepository(session)
    await repository.lock()
    row = await repository.mark(work_id)
    if row is None:
        raise NotFound("Твір не має такої позначки.")
    title = await repository.title(work_id) or ""
    audit.record(session, actor, "showcase.unmark", "work", work_id, title, was=row.kind)
    await repository.remove(row)
    await session.commit()
