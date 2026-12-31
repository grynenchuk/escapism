"""Statistics of authors and the achievements they earn.

Other modules tell this one what happened (`work_changed`, `work_removed`, `refresh`) inside their own
transaction, so numbers and honours, or the job that counts them, are saved with the change or not at all.
Only the changed work is read again; `rebuild` reads everything and repairs any difference.
"""

import uuid
from collections import Counter
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Invalid, NotFound
from app.core.text import fingerprint, meaningful_words
from app.modules.achievements import rules, signals, tallies
from app.modules.achievements.models import Achievement, AuthorStats, AuthorWork, LedgerState, WorkKind
from app.modules.achievements.repository import MIN_WORDS, AchievementRepository
from app.modules.achievements.schemas import (
    AchievementAdminOut,
    AchievementIn,
    AchievementItemOut,
    AchievementUpdate,
    HonoursOut,
    HonoursSettings,
    MonthOut,
    NextRankOut,
    ProgressOut,
    StatsOut,
)
from app.modules.analytics import tracking
from app.modules.audit import service as audit
from app.modules.awards import service as awards
from app.modules.certificates import service as certificates
from app.modules.contests import participation
from app.modules.duels import service as duels
from app.modules.events import service as events
from app.modules.follows import service as follows
from app.modules.jobs.service import enqueue
from app.modules.publications import marks
from app.modules.publications import service as publications
from app.modules.publications.facts import WorkFacts
from app.modules.social import posts
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.titles import service as titles
from app.modules.titles.schemas import Condition
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind

RECOUNT_JOB = "honours.recount"
ZONE = ZoneInfo("Europe/Kyiv")
ACTIVITY_MONTHS = 12


def _today() -> date:
    return datetime.now(ZONE).date()


def _kind(facts: WorkFacts) -> WorkKind:
    if facts.rubric == "poetry":
        return WorkKind.POETRY
    if facts.rubric == "prose" or facts.is_book:
        return WorkKind.PROSE
    return WorkKind.OTHER


async def _record(repository: AchievementRepository, facts: WorkFacts) -> None:
    """Brings what is remembered about one work up to date."""
    row = await repository.ledger_row(facts.id)
    fresh = row is None
    if row is None:
        if facts.published_at is None:
            return  # a draft is nobody's achievement
        row = AuthorWork(work_id=facts.id, user_id=facts.author_id, first_published_at=facts.published_at)
    row.kind = _kind(facts)
    row.words = sum(meaningful_words(text) for text in facts.texts)
    row.content_hash = fingerprint("\n".join(facts.texts))
    row.state = LedgerState.PUBLISHED if facts.published_at else LedgerState.DRAFT
    if fresh:
        await repository.add_ledger_row(row)
    # A day is earned by the first publication only: publishing again moves nothing.
    if facts.published_at and row.words >= MIN_WORDS:
        await repository.add_day(row.user_id, row.first_published_at.astimezone(ZONE).date())


async def work_changed(session: AsyncSession, work_id: uuid.UUID) -> None:
    """The work itself is remembered at once; what everything adds up to is counted by a job, so that
    nobody waits for it at the button «Опублікувати»."""
    await session.flush()
    facts = await publications.work_facts(session, work_id)
    if facts is None:
        return
    await _record(AchievementRepository(session), facts)
    await signals.soon(session, facts.author_id)


async def work_removed(session: AsyncSession, work_id: uuid.UUID) -> None:
    """Called before the work is deleted. What was earned stays; the totals no longer include it."""
    row = await AchievementRepository(session).ledger_row(work_id)
    if row is None:
        return
    row.state = LedgerState.DELETED
    await refresh(session, row.user_id)


async def measure(session: AsyncSession, user: User) -> dict[str, int]:
    repository = AchievementRepository(session)
    days = await repository.days(user.id)
    award_count, wins = await awards.counts(session, user.id)
    project_posts = await posts.project_post_count(session, user.id)
    events_joined = await events.joined_count(session, user.id)
    duel_count, duel_wins = await duels.totals(session, user.id)
    visits = await tallies.visited_days(session, user.id)
    texts = [(kind, words, at.astimezone(ZONE)) for kind, words, at in await repository.texts(user.id)]
    moments = [moment for _, _, moment in texts]
    reviewed, quoted = await posts.review_counts(session, user.id)
    ballots, judged = await participation.judging_counts(session, user.id)
    return {
        **await repository.work_totals(user.id),
        **await tallies.tally(session, user.id),
        **rules.by_kind(texts),
        "active_days": len(days),
        "streak": rules.longest_streak(days),
        "contests": await participation.count(session, user.id),
        "awards": award_count,
        "wins": wins,
        "duels": duel_count,
        "duel_wins": duel_wins,
        "project_posts": project_posts,
        "events_joined": events_joined,
        "initiatives": project_posts + events_joined,
        "years": rules.full_years(user.created_at.astimezone(ZONE).date(), _today()),
        "night_works": rules.night_count(moments),
        "best_day": rules.busiest_day(moments),
        "seasons": rules.seasons(days),
        "comeback": rules.longest_pause(days),
        "dawn_works": rules.dawn_count(moments),
        "weekdays": len({day.weekday() for day in days}),
        "hours": len({moment.hour for moment in moments}),
        "months": len({day.month for day in days}),
        "week_streak": rules.longest_week_streak(days),
        "festive_days": rules.feasts(days),
        "visits": len(visits),
        "visit_streak": rules.longest_streak(visits),
        "finished_works": await tracking.finished_works(session, user.id),
        "reposts": await marks.repost_count(session, user.id),
        "reviewed_works": reviewed,
        "quoted_works": quoted,
        "votes": ballots + await duels.votes_cast(session, user.id),
        "judged": judged,
        "likes_received": await marks.likes_received(session, user.id),
        "followers": (await follows.stats(session, user.id, None))[0],
    }


async def _tell(
    session: AsyncSession,
    user_id: uuid.UUID,
    kind: NotificationKind,
    achievement_id: uuid.UUID,
    title: str,
    note: str = "",
) -> None:
    await notify(
        session,
        [user_id],
        None,
        kind,
        group=f"{kind}:achievement:{achievement_id}",
        subject=f"досягнення «{title}»",
        note=note,
        link="/achievements",
    )


async def refresh(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Counts the totals, then gives whatever the rules now allow, with its Sparks. Safe to repeat. The
    caller commits."""
    user = await users.get(session, user_id)
    if user is None:
        return
    await session.flush()
    repository = AchievementRepository(session)
    # The wallet first, as every action that pays before it is counted here: one order, no deadlock.
    await wallet.hold(session, user_id)
    stats = await repository.locked_stats(user_id)
    if stats.counted_on is None:  # an account from before the honours: read its works once
        await _read_everything(session, user_id)
    await session.flush()
    metrics = await measure(session, user)
    stats.metrics, stats.counted_on = metrics, _today()
    for achievement in await repository.definitions():
        if rules.satisfied(achievement.conditions, metrics) and await repository.grant_once(
            user_id, achievement.id
        ):
            reward = rules.REWARDS[achievement.rarity]
            await wallet.apply(
                session, user_id, reward, TransactionKind.REWARD, "honour", f"honour:{achievement.id}",
                achievement.title,
            )  # fmt: skip
            await _tell(
                session, user_id, NotificationKind.HONOUR_GRANTED, achievement.id, achievement.title,
                f"Нараховано Іскорок: {reward}",
            )  # fmt: skip
    await titles.evaluate(session, user_id, metrics)
    await session.flush()


async def _read_everything(session: AsyncSession, user_id: uuid.UUID) -> None:
    repository = AchievementRepository(session)
    found = await publications.facts_of_author(session, user_id)
    for facts in found:
        await _record(repository, facts)
    existing = {facts.id for facts in found}
    for row in await repository.ledger_of(user_id):
        if row.work_id not in existing:
            row.state = LedgerState.DELETED


async def rebuild(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Reads every work again. The caller commits."""
    await AchievementRepository(session).locked_stats(user_id)
    await _read_everything(session, user_id)
    await refresh(session, user_id)


async def _current(session: AsyncSession, user_id: uuid.UUID, mine: bool) -> AuthorStats:
    """Counted today: anniversaries happen without anyone doing anything. One's own page is always fresh."""
    repository = AchievementRepository(session)
    stats = await repository.stats(user_id)
    if mine or stats is None or stats.counted_on != _today():
        await refresh(session, user_id)
        await session.commit()
        stats = await repository.stats(user_id)
    assert stats is not None
    return stats


async def _activity(repository: AchievementRepository, user_id: uuid.UUID) -> list[MonthOut]:
    today = _today()
    months: list[str] = []
    year, month = today.year, today.month
    for _ in range(ACTIVITY_MONTHS):
        months.append(f"{year}-{month:02d}")
        year, month = (year, month - 1) if month > 1 else (year - 1, 12)
    since = datetime.now(UTC) - timedelta(days=370)
    found = Counter(
        moment.astimezone(ZONE).strftime("%Y-%m")
        for moment in await repository.published_dates(user_id, since)
    )
    return [MonthOut(month=name, works=found[name]) for name in reversed(months)]


async def page(session: AsyncSession, viewer: User | None, slug: str) -> HonoursOut:
    profile = await publications.author(session, slug)
    mine = viewer is not None and viewer.id == profile.user_id
    return await _honours_of(session, profile.user_id, mine)


async def own(session: AsyncSession, user: User) -> HonoursOut:
    """One's own honours: there for everyone signed in, with or without a public page."""
    return await _honours_of(session, user.id, True)


async def _honours_of(session: AsyncSession, user_id: uuid.UUID, mine: bool) -> HonoursOut:
    stats = await _current(session, user_id, mine)
    repository = AchievementRepository(session)
    metrics = stats.metrics
    earned = {row.achievement_id: row for row in await repository.earned(user_id)}
    shares = await repository.shares()
    got = [
        AchievementItemOut.of(row.achievement, shares.get(row.achievement_id, 0), row.earned_at, [])
        for row in earned.values()
        if row.revoked_at is None
    ]
    ahead: list[AchievementItemOut] = []
    if mine or not stats.hide_locked:
        ahead = [
            AchievementItemOut.of(
                item, shares.get(item.id, 0), None, rules.progress(item.conditions, metrics)
            )
            for item in await repository.definitions()
            if item.id not in earned
        ]
    held = await titles.held(session, user_id)
    prizes = await awards.of_user(session, user_id)
    rank = await titles.next_rank(session, user_id, metrics) if mine else None
    return HonoursOut(
        primary_title=titles.primary(held),
        top_award=awards.most_important(prizes),
        awards=prizes,
        certificates=await certificates.of_user(session, user_id),
        next_rank=NextRankOut(
            name=rank.name,
            description=rank.description,
            progress=[ProgressOut.of(p) for p in rules.progress(rank.conditions, metrics)],
        )
        if rank
        else None,
        stats=StatsOut(
            works=metrics.get("works", 0),
            poems=metrics.get("poems", 0),
            prose=metrics.get("prose", 0),
            words=metrics.get("words", 0),
            contests=metrics.get("contests", 0),
            wins=metrics.get("wins", 0),
            awards=len(prizes),
            achievements=len(got),
            active_days=metrics.get("active_days", 0),
            activity=await _activity(repository, user_id),
        ),
        achievements=got + ahead,
        titles=held,
        mine=mine,
        hide_locked=stats.hide_locked,
    )


async def change_settings(session: AsyncSession, user: User, body: HonoursSettings) -> None:
    """How one's own page shows honours. Nothing here changes what was earned."""
    stats = await AchievementRepository(session).locked_stats(user.id)
    if body.hide_locked is not None:
        stats.hide_locked = body.hide_locked
    if body.primary_title_id is not None:
        await titles.choose_primary(session, user.id, body.primary_title_id)
    await session.commit()


async def earned_title(session: AsyncSession, user_id: uuid.UUID, achievement_id: uuid.UUID) -> str | None:
    """The name of an achievement this author holds, for a certificate."""
    row = await AchievementRepository(session).earned_one(user_id, achievement_id)
    return row.achievement.title if row and row.revoked_at is None else None


# Administration


def _require_admin(user: User) -> None:
    require(permissions_of(user), Permission.HONOURS_MANAGE)


def metrics_list(user: User) -> dict[str, str]:
    _require_admin(user)
    return rules.METRICS


def _conditions(items: list[Condition]) -> list[dict[str, Any]]:
    if unknown := [item.metric for item in items if item.metric not in rules.METRICS]:
        raise Invalid(f"Невідомий показник: {unknown[0]}.", "unknown_metric")
    return [item.model_dump() for item in items]


async def definitions(session: AsyncSession, user: User) -> list[AchievementAdminOut]:
    _require_admin(user)
    repository = AchievementRepository(session)
    holders = await repository.holders()
    return [
        AchievementAdminOut.of(row, holders.get(row.id, 0))
        for row in await repository.definitions(everything=True)
    ]


async def create(session: AsyncSession, user: User, body: AchievementIn) -> AchievementAdminOut:
    _require_admin(user)
    repository = AchievementRepository(session)
    if await repository.by_code(body.code):
        raise Conflict("Досягнення з таким кодом уже є.", "duplicate_code")
    values = body.model_dump(exclude={"conditions"})
    row = Achievement(**values, conditions=_conditions(body.conditions))
    await repository.add_definition(row)
    audit.record(session, user, "achievement.create", "achievement", row.id, row.title)
    await session.commit()
    return AchievementAdminOut.of(row, 0)


async def _definition(session: AsyncSession, achievement_id: uuid.UUID) -> Achievement:
    row = await AchievementRepository(session).definition(achievement_id)
    if row is None:
        raise NotFound("Досягнення не знайдено.")
    return row


async def update(
    session: AsyncSession, user: User, achievement_id: uuid.UUID, body: AchievementUpdate
) -> AchievementAdminOut:
    _require_admin(user)
    row = await _definition(session, achievement_id)
    changes = body.model_dump(exclude_none=True, exclude={"conditions", "archived"})
    for name, value in changes.items():
        setattr(row, name, value)
    if body.conditions is not None:
        row.conditions = _conditions(body.conditions)
        changes["conditions"] = row.conditions
    if body.archived is not None:
        row.archived_at = datetime.now(UTC) if body.archived else None
        changes["archived"] = body.archived
    audit.record(session, user, "achievement.update", "achievement", row.id, row.title, changes=changes)
    await session.commit()
    holders = await AchievementRepository(session).holders()
    return AchievementAdminOut.of(row, holders.get(row.id, 0))


async def remove(session: AsyncSession, user: User, achievement_id: uuid.UUID) -> None:
    """Deletes a rule nobody ever met; one that someone holds is archived, so their history stays."""
    _require_admin(user)
    repository = AchievementRepository(session)
    row = await _definition(session, achievement_id)
    audit.record(session, user, "achievement.remove", "achievement", row.id, row.title)
    if await repository.anyone_has(row.id):
        row.archived_at = datetime.now(UTC)
    else:
        await repository.remove_definition(row)
    await session.commit()


async def revoke(
    session: AsyncSession, user: User, slug: str, achievement_id: uuid.UUID, reason: str
) -> None:
    _require_admin(user)
    profile = await publications.author(session, slug)
    if not await AchievementRepository(session).revoke(profile.user_id, achievement_id, reason):
        raise NotFound("Такого досягнення в автора немає.")
    audit.record(
        session, user, "achievement.revoke", "user", profile.user_id, profile.alias,
        achievement=str(achievement_id), reason=reason,
    )  # fmt: skip
    row = await _definition(session, achievement_id)
    await _tell(session, profile.user_id, NotificationKind.HONOUR_REVOKED, achievement_id, row.title, reason)
    await session.commit()


async def recount_author(session: AsyncSession, user: User, slug: str) -> None:
    _require_admin(user)
    profile = await publications.author(session, slug)
    await rebuild(session, profile.user_id)
    audit.record(session, user, "honours.recount", "user", profile.user_id, profile.alias)
    await session.commit()


async def recount_later(session: AsyncSession, user_id: uuid.UUID, at: datetime, key: str) -> None:
    """For what becomes true by itself, such as an event one signed up for having begun."""
    delay = max(at - datetime.now(UTC), timedelta(0)) + timedelta(minutes=1)
    await enqueue(session, RECOUNT_JOB, {"user": str(user_id)}, f"{RECOUNT_JOB}:{key}:{user_id}", delay)


async def recount_everyone(session: AsyncSession, user: User) -> int:
    """One job per account, so a large platform is recounted in the background."""
    _require_admin(user)
    batch = uuid.uuid4()
    found = await AchievementRepository(session).active_user_ids()
    for user_id in found:
        await enqueue(session, RECOUNT_JOB, {"user": str(user_id)}, f"{RECOUNT_JOB}:{batch}:{user_id}")
    audit.record(session, user, "honours.recount_all", "system", "honours", accounts=len(found))
    await session.commit()
    return len(found)
