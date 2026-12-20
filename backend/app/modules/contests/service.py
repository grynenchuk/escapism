"""Rules of contests. Editors run them; anyone with a public profile enters one published work."""

import uuid
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.modules.audit import service as audit
from app.modules.contests.models import Contest, ContestEntry
from app.modules.contests.repository import ContestRepository
from app.modules.contests.schemas import ContestCreate, ContestOut, EntryOut, Stage
from app.modules.publications import service as publications
from app.modules.publications.schemas import AuthorOut, WorkCard
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind

LIMIT = 100


def _manages(user: User | None) -> bool:
    return user is not None and Permission.WORK_FEATURE in permissions_of(user)


def stage_of(contest: Contest, now: datetime) -> Stage:
    if contest.completed_at is not None:
        return "completed"
    return "accepting" if now < contest.closes_at else "judging"


async def _out(session: AsyncSession, contests: list[Contest], viewer: User | None) -> list[ContestOut]:
    repository = ContestRepository(session)
    ids = [contest.id for contest in contests]
    entries = await repository.entries(ids)
    judges = await repository.judges(ids)
    entry_ids = [entry.id for entry in entries]
    marks: dict[uuid.UUID, dict[uuid.UUID, int]] = {}
    for row in await repository.scores(entry_ids):
        marks.setdefault(row.entry_id, {})[row.judge_id] = row.score
    counts = await repository.vote_counts(entry_ids)
    voted = await repository.votes_of(viewer.id) if viewer else set()

    def average(entry_id: uuid.UUID) -> float | None:
        given = marks.get(entry_id)
        return round(sum(given.values()) / len(given), 1) if given else None

    now = datetime.now(UTC)
    manages = _manages(viewer)
    return [
        ContestOut(
            id=contest.id,
            title=contest.title,
            conditions=contest.conditions,
            topic=contest.topic,
            prize=contest.prize,
            closes_at=contest.closes_at,
            stage=stage_of(contest, now),
            entries=[
                EntryOut(
                    id=entry.id,
                    author=AuthorOut.of(entry.author),
                    work=WorkCard.of(entry.work),
                    place=entry.place,
                    mine=viewer is not None and entry.user_id == viewer.id,
                    score=average(entry.id) if manages or contest.completed_at else None,
                    votes=counts.get(entry.id, 0) if manages or contest.completed_at else None,
                    my_score=marks.get(entry.id, {}).get(viewer.id) if viewer else None,
                    my_vote=entry.id in voted,
                )
                for entry in entries
                if entry.contest_id == contest.id
            ],
            can_manage=manages,
            judges=[AuthorOut.of(row.judge) for row in judges if row.contest_id == contest.id],
            is_judge=viewer is not None
            and any(row.contest_id == contest.id and row.user_id == viewer.id for row in judges),
        )
        for contest in contests
    ]


async def listing(session: AsyncSession, viewer: User | None) -> list[ContestOut]:
    return await _out(session, list(await ContestRepository(session).all(LIMIT)), viewer)


async def _get(session: AsyncSession, contest_id: uuid.UUID) -> Contest:
    contest = await ContestRepository(session).get(contest_id, lock=True)
    if contest is None:
        raise NotFound("Конкурс не знайдено.")
    return contest


async def create(session: AsyncSession, user: User, body: ContestCreate) -> ContestOut:
    require(permissions_of(user), Permission.WORK_FEATURE)
    # A prize is new Sparks, so naming one takes the right to hand Sparks out.
    if body.prize:
        require(permissions_of(user), Permission.ECONOMY_MANAGE)
    title, conditions = body.title.strip(), body.conditions.strip()
    if len(title) < 2 or not conditions:
        raise Invalid("Вкажи назву та умови конкурсу.", "empty")
    if body.closes_at.tzinfo is None or body.closes_at <= datetime.now(UTC):
        raise Invalid("Термін приймання робіт має бути в майбутньому.", "deadline")
    contest = Contest(
        id=uuid.uuid4(),
        owner_id=user.id,
        title=title,
        conditions=conditions,
        topic=body.topic.strip(),
        prize=body.prize,
        closes_at=body.closes_at,
    )
    ContestRepository(session).add(contest)
    audit.record(session, user, "contest.create", "contest", contest.id, title, prize=body.prize)
    await session.commit()
    await session.refresh(contest)
    return (await _out(session, [contest], user))[0]


async def enter(session: AsyncSession, user: User, contest_id: uuid.UUID, work_slug: str) -> ContestOut:
    """Enters a work, or swaps it for another while the contest still accepts."""
    # Entries are signed, so entering needs a public profile.
    if not user.profile.is_public:
        raise Forbidden("Щоб узяти участь, відкрий свій профіль для читачів.", "profile_required")
    contest = await _get(session, contest_id)
    if stage_of(contest, datetime.now(UTC)) != "accepting":
        raise Conflict("Приймання робіт уже завершене.", "closed")
    if contest.owner_id == user.id:
        raise Forbidden("Організатор не бере участі у власному конкурсі.", "organizer")
    work = await publications.public_work(session, work_slug)
    if work is None or work.author_id != user.id:
        raise NotFound("Опублікований твір не знайдено.")
    repository = ContestRepository(session)
    if await repository.is_judge(contest.id, user.id):
        raise Forbidden("Суддя не подає робіт на конкурс, який оцінює.", "judge")
    entry = await repository.entry_of(contest.id, user.id)
    if entry is None:
        repository.add(ContestEntry(contest_id=contest.id, user_id=user.id, work_id=work.id))
    else:
        entry.work = work
    await session.commit()
    return (await _out(session, [contest], user))[0]


async def withdraw(session: AsyncSession, user: User, contest_id: uuid.UUID) -> ContestOut:
    contest = await _get(session, contest_id)
    if stage_of(contest, datetime.now(UTC)) != "accepting":
        raise Conflict("Приймання робіт уже завершене.", "closed")
    repository = ContestRepository(session)
    entry = await repository.entry_of(contest.id, user.id)
    if entry is not None:
        await repository.remove(entry)
    await session.commit()
    return (await _out(session, [contest], user))[0]


async def finish(
    session: AsyncSession, user: User, contest_id: uuid.UUID, places: list[uuid.UUID]
) -> ContestOut:
    """Names the places and pays the prize, once. Results are final."""
    require(permissions_of(user), Permission.WORK_FEATURE)
    contest = await _get(session, contest_id)
    if contest.prize:
        require(permissions_of(user), Permission.ECONOMY_MANAGE)
    stage = stage_of(contest, datetime.now(UTC))
    if stage != "judging":
        raise Conflict("Підсумки підбивають раз, після завершення приймання робіт.", "not_judging")
    entries = {entry.id: entry for entry in await ContestRepository(session).entries([contest.id])}
    if len(set(places)) != len(places) or any(entry_id not in entries for entry_id in places):
        raise Invalid("Обери різні роботи з цього конкурсу.", "places")
    for place, entry_id in enumerate(places, start=1):
        entries[entry_id].place = place
    contest.completed_at = datetime.now(UTC)
    winner = entries[places[0]]
    if contest.prize:
        if winner.user_id == user.id:
            raise Forbidden("Приз не можна присудити самому собі.", "self")
        await wallet.apply(
            session,
            winner.user_id,
            contest.prize,
            TransactionKind.REWARD,
            "contest",
            f"contest:{contest.id}",
            contest.title,
            user.id,
        )
    audit.record(session, user, "contest.finish", "contest", contest.id, contest.title)
    await session.commit()
    return (await _out(session, [contest], user))[0]


async def set_judge(
    session: AsyncSession, user: User, contest_id: uuid.UUID, slug: str, serves: bool
) -> ContestOut:
    require(permissions_of(user), Permission.WORK_FEATURE)
    contest = await _get(session, contest_id)
    if contest.completed_at is not None:
        raise Conflict("Підсумки вже оприлюднені.", "completed")
    judge = await publications.author(session, slug)
    repository = ContestRepository(session)
    if serves:
        if await repository.entry_of(contest.id, judge.user_id) is not None:
            raise Conflict("Учасник конкурсу не може його судити.", "participant")
        await repository.add_judge(contest.id, judge.user_id)
    else:
        await repository.remove_judge(contest.id, judge.user_id)
    action = "contest.judge_add" if serves else "contest.judge_remove"
    audit.record(session, user, action, "contest", contest.id, contest.title, judge=judge.alias)
    await session.commit()
    return (await _out(session, [contest], user))[0]


async def _judged_entry(session: AsyncSession, contest: Contest, entry_id: uuid.UUID) -> ContestEntry:
    if stage_of(contest, datetime.now(UTC)) != "judging":
        raise Conflict("Оцінюють і голосують після завершення приймання робіт.", "not_judging")
    for entry in await ContestRepository(session).entries([contest.id]):
        if entry.id == entry_id:
            return entry
    raise NotFound("Такої роботи в конкурсі немає.")


async def score(
    session: AsyncSession, user: User, contest_id: uuid.UUID, entry_id: uuid.UUID, value: int
) -> ContestOut:
    contest = await _get(session, contest_id)
    repository = ContestRepository(session)
    if not await repository.is_judge(contest.id, user.id):
        raise Forbidden("Оцінки ставлять лише судді конкурсу.", "not_judge")
    entry = await _judged_entry(session, contest, entry_id)
    await repository.set_score(entry.id, user.id, value)
    await session.commit()
    return (await _out(session, [contest], user))[0]


async def vote(session: AsyncSession, user: User, contest_id: uuid.UUID, entry_id: uuid.UUID) -> ContestOut:
    """One vote per reader; voting again moves it."""
    contest = await _get(session, contest_id)
    repository = ContestRepository(session)
    # Readers' choice is the choice of those with no other say in the contest.
    if await repository.is_judge(contest.id, user.id) or await repository.entry_of(contest.id, user.id):
        raise Forbidden("Судді та учасники не голосують як читачі.", "not_a_reader")
    entry = await _judged_entry(session, contest, entry_id)
    await repository.set_vote(contest.id, user.id, entry.id)
    await session.commit()
    return (await _out(session, [contest], user))[0]
