"""The rules of a linear contest: draft, submissions, one ranked ballot per reader, results, confirmation.

Changes to a contest and to its entries lock the contest's row first, so limits hold under concurrency.
"""

import secrets
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import slugify
from app.modules.achievements import service as honours
from app.modules.audit import service as audit
from app.modules.awards import service as awards
from app.modules.awards.schemas import AwardOut
from app.modules.communities import service as communities
from app.modules.contests.models import (
    Contest,
    ContestDecision,
    ContestEntry,
    ContestStatus,
    EntryStatus,
)
from app.modules.contests.repository import ContestRepository
from app.modules.contests.schemas import (
    Ballot,
    ConfirmResults,
    ContestCreate,
    ContestOut,
    ContestPhase,
    ContestUpdate,
    Decision,
    DecisionsOut,
    EntryCreate,
    EntryOut,
    EntryUpdate,
    ResultOut,
    ResultsOut,
    RevisionOut,
)
from app.modules.jobs.service import enqueue
from app.modules.publications import service as publications
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of

AWARDS_JOB = "contests.awards"
DATES = ("submissions_open_at", "submissions_close_at", "voting_close_at")
# Fixed once anyone has entered.
LOCKED = ("points_first", "points_second", "points_third", "max_entries_per_author", "max_participants")
CLEARABLE = frozenset({*DATES, "max_participants"})


def phase_of(contest: Contest, now: datetime) -> ContestPhase:
    if contest.submissions_open_at is None or now < contest.submissions_open_at:
        return "upcoming"
    if contest.submissions_close_at is None or now < contest.submissions_close_at:
        return "submissions"
    if contest.voting_close_at is None or now < contest.voting_close_at:
        return "voting"
    return "finished"


def _administers(user: User | None) -> bool:
    return user is not None and Permission.EVENT_MANAGE_ANY in permissions_of(user)


def _manages(contest: Contest, user: User | None) -> bool:
    return user is not None and (contest.curator_id == user.id or _administers(user))


# Seeing


async def _visible(session: AsyncSession, viewer: User | None, slug: str, *, lock: bool = False) -> Contest:
    contest = await ContestRepository(session).by_slug(slug, lock=lock)
    if contest is not None:
        if _manages(contest, viewer):
            return contest
        curator = await users.get(session, contest.curator_id)
        if contest.status != ContestStatus.DRAFT and curator is not None and users.is_active(curator):
            return contest
    raise NotFound("Конкурс не знайдено.")


async def _managed(session: AsyncSession, user: User, slug: str) -> Contest:
    contest = await _visible(session, user, slug, lock=True)
    if not _manages(contest, user):
        raise Forbidden()
    return contest


async def _views(session: AsyncSession, rows: Sequence[Contest], viewer: User | None) -> list[ContestOut]:
    repository = ContestRepository(session)
    ids = [row.id for row in rows]
    counts = await repository.entry_counts(ids)
    own = await repository.own_entry_counts(viewer.id, ids) if viewer else {}
    ballots = await repository.ballots_of(viewer.id, ids) if viewer else {}
    now = datetime.now(UTC)
    return [
        ContestOut.of(
            row,
            phase=phase_of(row, now),
            entries=counts.get(row.id, 0),
            my_entries=own.get(row.id, 0),
            ballot=ballots.get(row.id),
            can_manage=_manages(row, viewer),
        )
        for row in rows
    ]


async def _view(session: AsyncSession, slug: str, viewer: User | None) -> ContestOut:
    contest = await ContestRepository(session).by_slug(slug)
    if contest is None:
        raise NotFound("Конкурс не знайдено.")
    return (await _views(session, [contest], viewer))[0]


async def listing(
    session: AsyncSession, viewer: User | None, *, phase: str | None, mine: bool, limit: int, offset: int
) -> tuple[list[ContestOut], int]:
    if mine and viewer is None:
        return [], 0
    own = viewer.id if mine and viewer else None
    rows, total = await ContestRepository(session).search(own, phase, datetime.now(UTC), limit, offset)
    return await _views(session, rows, viewer), total


async def get(session: AsyncSession, viewer: User | None, slug: str) -> ContestOut:
    contest = await _visible(session, viewer, slug)
    return (await _views(session, [contest], viewer))[0]


# Running a contest


def _check(contest: Contest) -> None:
    """What must hold in every state."""
    if not contest.points_first > contest.points_second > contest.points_third:
        message = "Бали мають спадати: за перше місце найбільше."
        raise Invalid(message, "bad_points", {"points_first": message})
    previous: datetime | None = None
    for name in DATES:
        value: datetime | None = getattr(contest, name)
        if value is None:
            continue
        if previous is not None and value <= previous:
            message = "Строки мають іти по черзі: прийом, кінець прийому, кінець голосування."
            raise Invalid(message, "bad_dates", {name: message})
        previous = value


def _check_complete(contest: Contest) -> None:
    missing = [name for name in ("description", *DATES) if not getattr(contest, name)]
    if missing:
        raise Invalid(
            "Щоб опублікувати, заповни опис і всі три строки.",
            "incomplete",
            {name: "Заповни це поле." for name in missing},
        )
    if contest.voting_close_at is not None and contest.voting_close_at <= datetime.now(UTC):
        message = "Голосування вже мало б закінчитися. Зміни строки."
        raise Invalid(message, "past", {"voting_close_at": message})


async def _schedule_close(session: AsyncSession, contest: Contest) -> None:
    """A minute after voting closes. A moved deadline gets a job of its own; an early one does nothing."""
    if contest.voting_close_at is None:
        return
    delay = max(contest.voting_close_at - datetime.now(UTC), timedelta(0)) + timedelta(minutes=1)
    key = f"{AWARDS_JOB}:{contest.id}:{int(contest.voting_close_at.timestamp())}"
    await enqueue(session, AWARDS_JOB, {"contest": str(contest.id)}, key, delay)


async def create(session: AsyncSession, user: User, body: ContestCreate) -> ContestOut:
    communities.require_public_profile(user)
    slug = f"{slugify(body.title, 'konkurs', 80)}-{secrets.token_hex(3)}"
    contest = Contest(slug=slug, curator_id=user.id, **body.model_dump())
    _check(contest)
    await ContestRepository(session).add(contest)
    await session.commit()
    return await _view(session, slug, user)


async def update(session: AsyncSession, user: User, slug: str, body: ContestUpdate) -> ContestOut:
    contest = await _managed(session, user, slug)
    now = datetime.now(UTC)
    published = contest.status == ContestStatus.PUBLISHED
    if contest.status == ContestStatus.CANCELLED or (published and phase_of(contest, now) == "finished"):
        raise Conflict("Завершений чи скасований конкурс не змінюють.", "closed")
    changes: dict[str, Any] = {
        name: value
        for name, value in body.model_dump(exclude_unset=True).items()
        if value is not None or name in CLEARABLE
    }
    if wanted := changes.pop("curator_slug", None):
        if not _administers(user):
            raise Forbidden("Кураторство передає тільки адміністратор.", "admin_only")
        profile = await publications.author(session, wanted)
        audit.record(session, user, "contest.transfer", "contest", contest.id, contest.title, to=wanted)
        contest.curator_id = profile.user_id
    changes = {name: value for name, value in changes.items() if value != getattr(contest, name)}

    if published and await ContestRepository(session).has_entries(contest.id):
        if locked := [name for name in LOCKED if name in changes]:
            message = "Після першої заявки бали й ліміти не змінюються."
            raise Conflict(message, "locked", {name: message for name in locked})
        for name in DATES:
            if name not in changes:
                continue
            old, new = getattr(contest, name), changes[name]
            if old <= now or new is None or new <= old:
                message = "Строк можна лише подовжити, і тільки той, що ще не минув."
                raise Conflict(message, "only_extend", {name: message})
    for name, value in changes.items():
        setattr(contest, name, value)
    _check(contest)
    if published:
        _check_complete(contest)
        if "voting_close_at" in changes:
            await _schedule_close(session, contest)
    await session.commit()
    return await _view(session, slug, user)


async def publish(session: AsyncSession, user: User, slug: str) -> ContestOut:
    contest = await _managed(session, user, slug)
    if contest.status != ContestStatus.DRAFT:
        raise Conflict("Опублікувати можна тільки чернетку.", "not_draft")
    _check_complete(contest)
    contest.status = ContestStatus.PUBLISHED
    await _schedule_close(session, contest)
    await session.commit()
    return await _view(session, slug, user)


async def cancel(session: AsyncSession, user: User, slug: str) -> ContestOut:
    contest = await _managed(session, user, slug)
    if contest.status != ContestStatus.PUBLISHED or phase_of(contest, datetime.now(UTC)) == "finished":
        raise Conflict("Скасувати можна тільки опублікований незавершений конкурс.", "not_running")
    contest.status = ContestStatus.CANCELLED
    audit.record(session, user, "contest.cancel", "contest", contest.id, contest.title)
    await session.commit()
    return await _view(session, slug, user)


async def delete(session: AsyncSession, user: User, slug: str) -> None:
    contest = await _managed(session, user, slug)
    if contest.status != ContestStatus.DRAFT:
        raise Conflict("Видалити можна тільки чернетку.", "not_draft")
    audit.record(session, user, "contest.delete", "contest", contest.id, contest.title)
    await ContestRepository(session).remove(contest)
    await session.commit()


# Entries


def _require_phase(contest: Contest, *phases: ContestPhase) -> None:
    if contest.status != ContestStatus.PUBLISHED or phase_of(contest, datetime.now(UTC)) not in phases:
        raise Conflict("Зараз ця дія недоступна.", "closed")


def _same_title(entries: Sequence[ContestEntry], title: str, apart_from: uuid.UUID | None = None) -> None:
    """Awards are told apart by their titles."""
    if any(entry.id != apart_from and entry.title == title for entry in entries):
        message = "У тебе вже є заявка з такою назвою."
        raise Conflict(message, "duplicate_title", {"title": message})


async def entries(
    session: AsyncSession, viewer: User | None, slug: str, limit: int, offset: int
) -> tuple[list[EntryOut], int]:
    """Until submissions close, authors see only their own entries. Those who run the contest see all of
    them, because they may have to remove one."""
    contest = await _visible(session, viewer, slug)
    manages = _manages(contest, viewer)
    phase = phase_of(contest, datetime.now(UTC))
    sealed = phase in ("upcoming", "submissions") and not manages
    if sealed and viewer is None:
        return [], 0
    voting = phase == "voting"
    # Its own order for every viewer, so that no entry is always read first.
    shuffle = f"{contest.id}:{viewer.id if viewer else 'visitor'}" if voting else None
    rows, total = await ContestRepository(session).entries_page(
        contest.id,
        everything=manages,
        own_only=sealed,
        viewer=viewer.id if viewer else None,
        shuffle=shuffle,
        limit=limit,
        offset=offset,
    )
    mine = viewer.id if viewer else None
    return [EntryOut.of(row, mine=row.author_id == mine, manages=manages) for row in rows], total


async def _entry_view(session: AsyncSession, contest: Contest, entry_id: uuid.UUID, user: User) -> EntryOut:
    entry = await ContestRepository(session).entry(contest.id, entry_id)
    if entry is None:
        raise NotFound("Заявку не знайдено.")
    return EntryOut.of(entry, mine=entry.author_id == user.id, manages=_manages(contest, user))


async def add_entry(session: AsyncSession, user: User, slug: str, body: EntryCreate) -> EntryOut:
    contest = await _visible(session, user, slug, lock=True)
    _require_phase(contest, "submissions")
    repository = ContestRepository(session)
    own = await repository.entries_of(contest.id, user.id)
    # A removed entry still counts, so removal is not a way to send another.
    if len(own) >= contest.max_entries_per_author:
        raise Conflict("Ти вже подав найбільшу дозволену кількість творів.", "limit_reached")
    limit = contest.max_participants
    if not own and limit is not None and len(await repository.participants(contest.id)) >= limit:
        raise Conflict("У конкурсі вже найбільша кількість учасників.", "full")
    _same_title(own, body.title)
    entry = ContestEntry(id=uuid.uuid4(), contest_id=contest.id, author_id=user.id, **body.model_dump())
    await repository.add(entry)
    await session.commit()
    return await _entry_view(session, contest, entry.id, user)


async def _entry(session: AsyncSession, contest: Contest, entry_id: uuid.UUID, user: User) -> ContestEntry:
    """An entry the user may act on: their own, or any for those who run the contest."""
    entry = await ContestRepository(session).entry(contest.id, entry_id)
    if entry is None:
        raise NotFound("Заявку не знайдено.")
    if entry.author_id != user.id and not _manages(contest, user):
        raise Forbidden()
    return entry


async def update_entry(
    session: AsyncSession, user: User, slug: str, entry_id: uuid.UUID, body: EntryUpdate
) -> EntryOut:
    contest = await _visible(session, user, slug, lock=True)
    entry = await _entry(session, contest, entry_id, user)
    if entry.author_id != user.id:
        raise Forbidden("Твір змінює тільки автор.", "author_only")
    _require_phase(contest, "submissions")
    if entry.status != EntryStatus.ACTIVE:
        raise Conflict("Прибрану заявку не можна змінити.", "removed")
    if body.title is not None:
        _same_title(await ContestRepository(session).entries_of(contest.id, user.id), body.title, entry.id)
    for name, value in body.model_dump(exclude_none=True).items():
        setattr(entry, name, value)
    await session.commit()
    return await _entry_view(session, contest, entry_id, user)


async def remove_entry(
    session: AsyncSession, user: User, slug: str, entry_id: uuid.UUID, reason: str
) -> None:
    """An author takes their entry back while submissions are open. The curator removes one, with a
    reason, until voting closes; ballots keep their other places."""
    contest = await _visible(session, user, slug, lock=True)
    entry = await _entry(session, contest, entry_id, user)
    own = entry.author_id == user.id
    taking_back = own and entry.status == EntryStatus.ACTIVE
    if taking_back and phase_of(contest, datetime.now(UTC)) == "submissions":
        _require_phase(contest, "submissions")
        await ContestRepository(session).remove(entry)
    else:
        if not _manages(contest, user):
            raise Conflict("Забрати твір можна лише до кінця прийому.", "closed")
        _require_phase(contest, "upcoming", "submissions", "voting")
        if not reason:
            message = "Напиши причину."
            raise Invalid(message, "reason_required", {"reason": message})
        entry.status, entry.removed_reason = EntryStatus.REMOVED, reason
        audit.record(session, user, "contest.entry_remove", "contest", contest.id, entry.title, reason=reason)
    await session.commit()


# Voting and results


async def vote(session: AsyncSession, user: User, slug: str, body: Ballot) -> ContestOut:
    contest = await _visible(session, user, slug, lock=True)
    _require_phase(contest, "voting")
    if user.email_verified_at is None:
        raise Forbidden("Щоб голосувати, підтвердь пошту.", "email_unverified")
    repository = ContestRepository(session)
    others = {entry.id for entry in await repository.active_entries(contest.id) if entry.author_id != user.id}
    choices = [body.first, body.second, body.third]
    needed = min(3, len(others))
    given = [choice for choice in choices if choice is not None]
    if await repository.ballot(contest.id, user.id) is not None:
        raise Conflict("Твій бюлетень уже прийнято.", "duplicate")
    in_order = choices[: len(given)] == given
    if len(given) != needed or not in_order or len(set(given)) != len(given) or not others >= set(given):
        raise Invalid(f"Обери різні чужі твори на місця: {needed}.", "bad_ballot")
    if not await repository.add_ballot_once(contest.id, user.id, choices):
        raise Conflict("Твій бюлетень уже прийнято.", "duplicate")
    await session.commit()
    return await _view(session, slug, user)


Standing = tuple[ContestEntry, int, int, int, int | None]


async def _standings(session: AsyncSession, contest: Contest) -> tuple[list[Standing], int]:
    """(entry, points, first places, second places, place), best first. Ties share a place."""
    repository = ContestRepository(session)
    entries = await repository.active_entries(contest.id)
    ballots = await repository.ballots(contest.id)
    score = {entry.id: [0, 0, 0] for entry in entries}
    worth = (contest.points_first, contest.points_second, contest.points_third)
    for ballot in ballots:
        chosen = (ballot.first_entry_id, ballot.second_entry_id, ballot.third_entry_id)
        for position, entry_id in enumerate(chosen):
            if entry_id is None or entry_id not in score:
                continue
            score[entry_id][0] += worth[position]
            if position < 2:
                score[entry_id][position + 1] += 1
    # The sort is stable, so entries that tie stay in the order they came in.
    ordered = sorted(entries, key=lambda entry: score[entry.id], reverse=True)
    standings: list[Standing] = []
    previous, place = None, 0
    for number, entry in enumerate(ordered, start=1):
        points, firsts, seconds = score[entry.id]
        if score[entry.id] != previous:
            previous, place = score[entry.id], number
        standings.append((entry, points, firsts, seconds, place if points else None))
    return standings, len(ballots)


async def close_voting(session: AsyncSession, contest_id: uuid.UUID) -> str:
    """Once, when voting is over: tells the participants. Awards wait for the curator. The caller commits."""
    repository = ContestRepository(session)
    contest = await repository.by_id(contest_id, lock=True)
    if contest is None or contest.status != ContestStatus.PUBLISHED:
        return "no such contest"
    if phase_of(contest, datetime.now(UTC)) != "finished":
        return "voting is not over"
    if contest.results_at is not None:
        return "already announced"
    standings, _ = await _standings(session, contest)
    contest.results_at = datetime.now(UTC)
    recipients = {entry.author_id for entry, *_ in standings}
    await notify(
        session,
        recipients,
        contest.curator_id,
        NotificationKind.CONTEST_RESULTS,
        group=f"contest_results:{contest.id}",
        contest_id=contest.id,
    )
    for user_id in sorted(recipients):
        await honours.refresh(session, user_id)
    return f"announced: {len(recipients)}"


async def results(session: AsyncSession, viewer: User | None, slug: str) -> ResultsOut:
    """Nobody, the curator included, sees points or places before voting closes."""
    contest = await _visible(session, viewer, slug)
    if contest.status != ContestStatus.PUBLISHED or phase_of(contest, datetime.now(UTC)) != "finished":
        raise Conflict("Результати зʼявляться після кінця голосування.", "not_finished")
    if contest.results_at is None:
        await close_voting(session, contest.id)
        await session.commit()
    standings, ballots = await _standings(session, contest)
    mine, manages = viewer.id if viewer else None, _manages(contest, viewer)
    items = [
        ResultOut(
            place=place,
            points=points,
            first_places=firsts,
            second_places=seconds,
            entry=EntryOut.of(entry, mine=entry.author_id == mine, manages=manages),
        )
        for entry, points, firsts, seconds, place in standings
    ]
    return ResultsOut(ballots_count=ballots, items=items)


# Confirming the results

# A contest counts towards wins and ranks only with at least this many authors, so that a contest made for
# oneself and a friend earns nothing.
MIN_AUTHORS = 3
CURATOR_SIGN = "Організатор конкурсу"


async def _finished_for_manager(session: AsyncSession, user: User, slug: str) -> Contest:
    contest = await _managed(session, user, slug)
    if contest.status != ContestStatus.PUBLISHED or phase_of(contest, datetime.now(UTC)) != "finished":
        raise Conflict("Результати підтверджують після кінця голосування.", "not_finished")
    return contest


def _default_title(decision: Decision) -> str:
    named = {
        "finalist": "Фіналіст конкурсу",
        "jury": "Спеціальна відзнака журі",
        "audience": "Приз глядацьких симпатій",
    }
    text = named.get(decision.kind, f"{decision.place} місце")
    return f"{text} · «{decision.nomination}»" if decision.nomination else text


async def decisions(session: AsyncSession, user: User, slug: str) -> DecisionsOut:
    contest = await _finished_for_manager(session, user, slug)
    repository = ContestRepository(session)
    standings, _ = await _standings(session, contest)
    history = await repository.decisions(contest.id)
    if history:
        chosen = [Decision(**item) for item in history[0].decisions if item.get("kind") != "participant"]
        participants = any(item.get("kind") == "participant" for item in history[0].decisions)
    else:
        participants = False
        chosen = [
            Decision(entry_id=entry.id, kind="place", place=place)
            for entry, _, _, _, place in standings
            if place and place <= 3 and entry.author_id != contest.curator_id
        ]
    await session.commit()
    return DecisionsOut(
        confirmed_at=contest.results_confirmed_at,
        decisions=chosen,
        participants=participants,
        entries=[
            EntryOut.of(entry, mine=entry.author_id == user.id, manages=True) for entry, *_ in standings
        ],
        history=[
            RevisionOut(
                revision=row.revision,
                actor=row.actor_label.split(" <")[0],
                reason=row.reason,
                created_at=row.created_at,
                decisions=len(row.decisions),
            )
            for row in history
        ],
    )


def _key(
    contest_id: uuid.UUID, user_id: uuid.UUID, kind: str, place: int | None, nomination: str, entry: str
) -> str:
    return f"contest:{contest_id}:{user_id}:{kind}:{place or ''}:{nomination}:{entry}"[:300]


async def confirm(session: AsyncSession, user: User, slug: str, body: ConfirmResults) -> None:
    """Makes the decisions official: awards and certificates appear, what was dropped is revoked (and kept),
    and every participant's honours are counted again. Saying the same twice changes nothing."""
    contest = await _finished_for_manager(session, user, slug)
    repository = ContestRepository(session)
    history = await repository.decisions(contest.id)
    if history and len(body.reason) < 3:
        message = "Напиши, чому виправляєш результати."
        raise Invalid(message, "reason_required", {"reason": message})
    standings, _ = await _standings(session, contest)
    entries = {entry.id: (entry, points) for entry, points, *_ in standings}
    curator = await users.get(session, contest.curator_id)
    assert curator is not None
    counts = len({entry.author_id for entry, *_ in standings}) >= MIN_AUTHORS

    wanted: dict[str, dict[str, Any]] = {}
    recorded: list[dict[str, Any]] = []

    def want(entry: ContestEntry, points: int, decision: dict[str, Any], title: str) -> None:
        key = _key(
            contest.id,
            entry.author_id,
            decision["kind"],
            decision.get("place"),
            decision.get("nomination", ""),
            entry.title,
        )
        wanted[key] = dict(
            user_id=entry.author_id,
            kind=decision["kind"],
            title=title,
            place=decision.get("place"),
            nomination=decision.get("nomination", ""),
            points=points,
            entry_title=entry.title,
            contest_id=contest.id,
            contest_title=contest.title,
            issuer=curator.profile.alias,
            counts=counts,
        )
        recorded.append(decision)

    for decision in body.decisions:
        found = entries.get(decision.entry_id)
        if found is None:
            raise Invalid("Такої чинної заявки в конкурсі немає.", "bad_entry")
        entry, points = found
        if entry.author_id in (contest.curator_id, user.id):
            raise Forbidden("Організатор не може нагородити власний твір.", "self_award")
        if (decision.kind == "place") != (decision.place is not None):
            raise Invalid("Місце вказують тільки для нагороди за місце.", "bad_place")
        want(entry, points, decision.model_dump(mode="json"), decision.title or _default_title(decision))
    if body.participants:
        recognised = {entries[d.entry_id][0].author_id for d in body.decisions}
        for entry, points in entries.values():
            if entry.author_id not in recognised and entry.author_id not in (contest.curator_id, user.id):
                recognised.add(entry.author_id)
                want(entry, points, {"entry_id": str(entry.id), "kind": "participant"}, "Учасник конкурсу")

    held = {
        _key(contest.id, a.user_id, a.kind, a.place, a.nomination, a.entry_title): a
        for a in await awards.of_contest(session, contest.id)
        # Awards given by the administration are not the curator's to take back.
        if a.issuer != awards.PLATFORM
    }
    dropped = [award for key, award in held.items() if key not in wanted]
    for award in dropped:
        await awards.take_back(session, award, body.reason or "Виправлення результатів")
    await session.flush()
    for key, values in wanted.items():
        if key not in held:
            await awards.give(session, user, dedupe_key=key, certificate=True, **values)

    contest.results_confirmed_at = datetime.now(UTC)
    await repository.add_decision(
        ContestDecision(
            contest_id=contest.id,
            revision=history[0].revision + 1 if history else 1,
            actor_label=audit.label(user),
            reason=body.reason,
            decisions=recorded,
        )
    )
    audit.record(session, user, "contest.confirm", "contest", contest.id, contest.title, reason=body.reason)
    # In one order every time, so two confirmations cannot wait for each other.
    for user_id in sorted({e.author_id for e, _ in entries.values()} | {a.user_id for a in dropped}):
        await honours.refresh(session, user_id)
    await session.commit()


async def official(session: AsyncSession, viewer: User | None, slug: str) -> list[AwardOut]:
    """The confirmed awards of a contest."""
    contest = await _visible(session, viewer, slug)
    return await awards.of_contest_public(session, contest.id, contest.slug)
