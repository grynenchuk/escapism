"""The themes of the week: a duel anyone may join.

Three appear every Monday, at midnight in Kyiv; administrators may name their own in advance. From Monday to
Thursday people write, each text sealed; from Friday to Sunday readers vote, once for each theme and never
for themselves. The best text brings its author the same point as a won duel.

A week is opened and decided by a scheduled task, and again on any read, so a late task loses nothing.
"""

import uuid
from collections.abc import Sequence
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import meaningful_words
from app.modules.audit import service as audit
from app.modules.duels.models import Outcome, ThemeEntry, WeekTheme
from app.modules.duels.schemas import (
    DuelOutcome,
    DuelTextIn,
    DuelVoteIn,
    ThemeDetail,
    ThemeEntryOut,
    ThemeIn,
    ThemeOut,
    ThemePhase,
    ThemesOut,
)
from app.modules.duels.service import MIN_VOTES, MIN_WORDS, ZONE, moderates
from app.modules.duels.topics import TOPICS
from app.modules.duels.weekly_repository import WeeklyRepository
from app.modules.publications import service as publications
from app.modules.publications.schemas import AuthorOut
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

THEMES = 3
MOST_THEMES = 6
MIN_ENTRIES = 2
WEEK = timedelta(days=7)
WRITING = timedelta(days=4)
# How far ahead a theme may be named.
AHEAD = 8 * WEEK
# How many past weeks the page shows; all but the last one only where somebody wrote.
SHOWN = 12 * WEEK
# The week the list of topics is counted from.
FIRST = date(2026, 1, 5)


def monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def this_week() -> date:
    return monday(datetime.now(ZONE).date())


def _midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, ZONE).astimezone(UTC)


def settled_at(week: date) -> datetime:
    """The moment voting ended, so that the point belongs to the right month."""
    return _midnight(week + WEEK) - timedelta(seconds=1)


def phase_of(week: date, now: datetime) -> ThemePhase:
    if now < _midnight(week):
        return "upcoming"
    if now < _midnight(week + WRITING):
        return "writing"
    return "voting" if now < _midnight(week + WEEK) else "finished"


def _manages(user: User | None) -> bool:
    return user is not None and Permission.CONTEST_OFFICIAL in permissions_of(user)


async def _open_week(repository: WeeklyRepository, week: date) -> bool:
    """Fills the week up to three themes, after whatever was named for it."""
    named = {theme.title for theme in await repository.of_weeks(week, week)}
    if len(named) >= THEMES:
        return False
    start = (week - FIRST).days // 7 * THEMES
    for step in range(len(TOPICS)):
        title, description = TOPICS[(start + step) % len(TOPICS)]
        if title not in named:
            await repository.add(week, title, description)
            named.add(title)
        if len(named) >= THEMES:
            break
    return True


async def _settle(session: AsyncSession, week: date) -> bool:
    """Decides every theme whose voting is over."""
    repository = WeeklyRepository(session)
    due = await repository.unsettled(week)
    if not due:
        return False
    ids = [theme.id for theme in due]
    counts = await repository.counts(ids)
    entries: dict[uuid.UUID, list[ThemeEntry]] = {}
    for entry in await repository.entries(ids):
        entries.setdefault(entry.theme_id, []).append(entry)
    for theme in due:
        written = entries.get(theme.id, [])
        votes = {entry.author_id: counts.get((theme.id, entry.author_id), 0) for entry in written}
        theme.results_at = settled_at(theme.week)
        if len(written) < MIN_ENTRIES:
            theme.outcome = Outcome.NO_CONTEST
            continue
        if sum(votes.values()) < MIN_VOTES:
            theme.outcome = Outcome.FEW_VOTES
            continue
        most = max(votes.values())
        best = [entry for entry in written if votes[entry.author_id] == most]
        theme.outcome = Outcome.WIN if len(best) == 1 else Outcome.DRAW
        for entry in best:
            entry.result = theme.outcome
        await notify(
            session,
            [entry.author_id for entry in best],
            None,
            NotificationKind.HONOUR_GRANTED,
            group=f"duel-theme:{theme.id}",
            subject=f"Найкращий текст тижня на тему «{theme.title}»"[:200],
            link=f"/duels/themes/{theme.id}",
        )
    return True


async def turn(session: AsyncSession) -> None:
    """Opens this week and decides the ones before it. Commits when there was something to do."""
    week = this_week()
    opened = await _open_week(WeeklyRepository(session), week)
    if await _settle(session, week) or opened:
        await session.commit()


async def _views(
    session: AsyncSession, themes: Sequence[WeekTheme], viewer: User | None
) -> list[ThemeDetail]:
    repository = WeeklyRepository(session)
    ids = [theme.id for theme in themes]
    entries: dict[uuid.UUID, list[ThemeEntry]] = {}
    for entry in await repository.entries(ids):
        entries.setdefault(entry.theme_id, []).append(entry)
    counts = await repository.counts(ids)
    voted = await repository.votes_of(viewer.id, ids) if viewer else {}
    now = datetime.now(UTC)
    verified = viewer is not None and viewer.email_verified_at is not None
    out = []
    for theme in themes:
        written = entries.get(theme.id, [])
        phase = phase_of(theme.week, now)
        by_id = {entry.author_id: AuthorOut.of(entry.profile) for entry in written}
        sealed = phase in ("upcoming", "writing")
        choice = by_id.get(voted[theme.id]) if theme.id in voted else None
        outcome: DuelOutcome | None = None
        if theme.outcome:
            outcome = Outcome(theme.outcome).value
        out.append(
            ThemeDetail(
                id=str(theme.id),
                week=theme.week,
                title=theme.title,
                description=theme.description,
                phase=phase,
                writing_close_at=_midnight(theme.week + WRITING),
                voting_close_at=_midnight(theme.week + WEEK),
                authors=list(by_id.values()),
                winners=[by_id[entry.author_id] for entry in written if entry.result],
                outcome=outcome,
                min_votes=MIN_VOTES,
                joined=viewer is not None and viewer.id in by_id,
                can_write=phase == "writing" and verified,
                can_vote=phase == "voting" and verified and theme.id not in voted,
                can_moderate=moderates(viewer),
                entries=[
                    ThemeEntryOut(
                        author=by_id[entry.author_id],
                        title=entry.title,
                        body=entry.body,
                        votes=counts.get((theme.id, entry.author_id), 0) if phase == "finished" else None,
                        best=entry.result is not None,
                    )
                    for entry in written
                    if not sealed or (viewer and entry.author_id == viewer.id)
                ],
                my_vote=choice.slug if choice else None,
            )
        )
    return out


def _brief(theme: ThemeDetail) -> ThemeOut:
    return ThemeOut.model_validate(theme.model_dump(exclude={"entries", "my_vote"}))


async def overview(session: AsyncSession, viewer: User | None) -> ThemesOut:
    await turn(session)
    week, manages = this_week(), _manages(viewer)
    rows = await WeeklyRepository(session).of_weeks(week - SHOWN, week + AHEAD if manages else week)
    themes = [_brief(theme) for theme in await _views(session, rows, viewer)]
    return ThemesOut(
        current=[theme for theme in themes if theme.week == week],
        previous=[
            theme for theme in themes if theme.week == week - WEEK or (theme.week < week and theme.authors)
        ],
        upcoming=[theme for theme in reversed(themes) if theme.week > week],
        can_manage=manages,
    )


async def _found(
    session: AsyncSession, viewer: User | None, theme_id: uuid.UUID, *, lock: bool = False
) -> WeekTheme:
    theme = await WeeklyRepository(session).get(theme_id, lock=lock)
    if theme is None or (theme.week > this_week() and not _manages(viewer)):
        raise NotFound("Тему не знайдено.")
    return theme


async def get(session: AsyncSession, viewer: User | None, theme_id: uuid.UUID) -> ThemeDetail:
    await turn(session)
    return (await _views(session, [await _found(session, viewer, theme_id)], viewer))[0]


async def write(session: AsyncSession, user: User, theme_id: uuid.UUID, body: DuelTextIn) -> ThemeDetail:
    theme = await _found(session, user, theme_id, lock=True)
    if phase_of(theme.week, datetime.now(UTC)) != "writing":
        raise Conflict("Час писати на цю тему минув або ще не настав.", "closed")
    if user.email_verified_at is None:
        raise Forbidden("Щоб долучитися, підтвердь пошту.", "email_unverified")
    if not await publications.is_public_author(session, user.id):
        raise Forbidden("Відкрий свою сторінку автора, щоб долучитися.", "profile_closed")
    if meaningful_words(body.body) < MIN_WORDS:
        message = f"Потрібно щонайменше {MIN_WORDS} слів."
        raise Invalid(message, "too_short", {"body": message})
    await WeeklyRepository(session).put_entry(theme.id, user.id, body.title, body.body)
    await session.commit()
    return (await _views(session, [theme], user))[0]


async def withdraw(session: AsyncSession, user: User, theme_id: uuid.UUID, slug: str) -> ThemeDetail:
    """An author takes their text back while people write; a moderator may remove any at any time."""
    theme = await _found(session, user, theme_id, lock=True)
    repository = WeeklyRepository(session)
    entry = next((row for row in await repository.entries([theme.id]) if row.profile.slug == slug), None)
    if entry is None:
        raise NotFound("Тексту не знайдено.")
    own = entry.author_id == user.id and phase_of(theme.week, datetime.now(UTC)) == "writing"
    if not own:
        if not moderates(user):
            raise Forbidden("Забрати можна лише свій текст і лише доки триває письмо.")
        audit.record(
            session, user, "duel.theme_entry_remove", "duel_theme", theme.id, theme.title, author=slug
        )
    await repository.remove_entry(theme.id, entry.author_id)
    await session.commit()
    return (await _views(session, [theme], user))[0]


async def vote(session: AsyncSession, user: User, theme_id: uuid.UUID, body: DuelVoteIn) -> ThemeDetail:
    theme = await _found(session, user, theme_id, lock=True)
    if phase_of(theme.week, datetime.now(UTC)) != "voting":
        raise Conflict("Зараз голосування не триває.", "closed")
    if user.email_verified_at is None:
        raise Forbidden("Щоб голосувати, підтвердь пошту.", "email_unverified")
    repository = WeeklyRepository(session)
    choice = {row.profile.slug: row.author_id for row in await repository.entries([theme.id])}.get(
        body.author_slug
    )
    if choice is None:
        raise Invalid("Обери один із текстів цієї теми.", "bad_choice")
    if choice == user.id:
        raise Forbidden("За власний текст не голосують.", "own_text")
    if not await repository.add_vote_once(theme.id, user.id, choice):
        raise Conflict("Твій голос уже прийнято.", "duplicate")
    await session.commit()
    return (await _views(session, [theme], user))[0]


async def add(session: AsyncSession, user: User, body: ThemeIn) -> ThemeOut:
    require(permissions_of(user), Permission.CONTEST_OFFICIAL)
    week, now = monday(body.week), this_week()
    if phase_of(week, datetime.now(UTC)) not in ("upcoming", "writing"):
        raise Conflict("Писати цього тижня вже пізно: обери наступний.", "past_period")
    if week > now + AHEAD:
        raise Invalid("Назвати тему наперед можна щонайбільше за 8 тижнів.", "too_far")
    repository = WeeklyRepository(session)
    if len(await repository.of_weeks(week, week)) >= MOST_THEMES:
        raise Conflict(f"На тиждень можна мати щонайбільше {MOST_THEMES} тем.", "too_many")
    added = await repository.add(week, body.title, body.description)
    if added is None:
        raise Conflict("Така тема на цей тиждень уже є.", "duplicate")
    audit.record(session, user, "duel.theme_add", "duel_theme", added, body.title, week=week.isoformat())
    await session.commit()
    return _brief((await _views(session, [await _found(session, user, added)], user))[0])


async def remove(session: AsyncSession, user: User, theme_id: uuid.UUID) -> None:
    require(permissions_of(user), Permission.CONTEST_OFFICIAL)
    theme = await _found(session, user, theme_id, lock=True)
    if theme.week <= this_week():
        raise Conflict("Тиждень уже почався: прибрати можна лише майбутню тему.", "closed")
    audit.record(session, user, "duel.theme_remove", "duel_theme", theme.id, theme.title)
    await WeeklyRepository(session).remove(theme)
    await session.commit()
