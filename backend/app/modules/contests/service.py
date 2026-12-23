"""The rules of a contest: draft, submissions, ballots or jury marks, results, confirmation.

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
from app.modules.contests import audience, judging
from app.modules.contests.access import (
    BASIC_RUNNING_LIMIT,
    BLOCK_MESSAGES,
    administers,
    announced,
    entry_block,
    manages,
    phase_of,
)
from app.modules.contests.models import (
    JURY_SHARE,
    WITH_BALLOTS,
    WITH_JURY,
    Contest,
    ContestDecision,
    ContestEntry,
    ContestScope,
    ContestStatus,
    EntryStatus,
    JudgeStatus,
    Judging,
    QualificationLevel,
    ResultsVisibility,
)
from app.modules.contests.repository import ContestRepository
from app.modules.contests.schemas import (
    AssignedEntry,
    Ballot,
    BallotOut,
    CommunityRef,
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
    JudgeOut,
    ResultOut,
    ResultsOut,
    RevisionOut,
    ScoreInput,
    SheetRow,
    Viewing,
)
from app.modules.follows import service as follows
from app.modules.publications import service as publications
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of

AWARDS_JOB = audience.AWARDS_JOB
DATES = ("submissions_open_at", "submissions_close_at", "voting_close_at")
# Fixed once anyone has entered.
LOCKED = (
    "points_first",
    "points_second",
    "points_third",
    "max_entries_per_author",
    "max_participants",
    "judging",
    "criteria",
    "judges_per_entry",
    "anonymous",
    "results_visibility",
)
CLEARABLE = frozenset(
    {*DATES, "max_participants", "category_id", "judges_per_entry", "held_at", "results_announce_at"}
)
# A change of these is worth telling those who take part.
TELLING = frozenset(
    {*DATES, "title", "description", "rules", "requirements", "results_announce_at", "held_at"}
)
DEFAULT_CRITERIA = [{"name": "Загальна оцінка", "max": 10, "weight": 1}]
SITTING = (JudgeStatus.INVITED, JudgeStatus.ACCEPTED)


# Seeing


async def _hosted(session: AsyncSession, contest: Contest, user: User | None) -> bool:
    if user is None or contest.community_id is None:
        return False
    return await communities.is_host_of(session, user.id, contest.community_id)


async def _manages(session: AsyncSession, contest: Contest, user: User | None) -> bool:
    return manages(contest, user, hosted=await _hosted(session, contest, user))


async def _may_see(session: AsyncSession, viewer: User | None, contest: Contest) -> bool:
    if await _manages(session, contest, viewer):
        return True
    if viewer is not None:
        judge = await ContestRepository(session).judge(contest.id, viewer.id)
        if judge is not None and judge.status in SITTING:
            return True
    if contest.status == ContestStatus.DRAFT:
        return False
    if contest.curator_id is not None:
        curator = await users.get(session, contest.curator_id)
        if curator is None or not users.is_active(curator):
            return False
    if contest.scope != ContestScope.COMMUNITY:
        return True
    # A community's contest is as open as the community.
    return contest.community_id is not None and await communities.may_read(
        session, viewer, contest.community_id
    )


async def _visible(session: AsyncSession, viewer: User | None, slug: str, *, lock: bool = False) -> Contest:
    contest = await ContestRepository(session).by_slug(slug, lock=lock)
    if contest is not None and await _may_see(session, viewer, contest):
        return contest
    raise NotFound("Конкурс не знайдено.")


async def managed(session: AsyncSession, user: User, slug: str) -> Contest:
    contest = await _visible(session, user, slug, lock=True)
    if not await _manages(session, contest, user):
        raise Forbidden()
    return contest


async def _views(session: AsyncSession, rows: Sequence[Contest], viewer: User | None) -> list[ContestOut]:
    repository = ContestRepository(session)
    ids = [row.id for row in rows]
    counts = await repository.entry_counts(ids)
    participants = await repository.participant_counts(ids)
    own = await repository.own_entry_counts(viewer.id, ids) if viewer else {}
    ballots = await repository.ballots_of(viewer.id, ids) if viewer else {}
    judging_in = await repository.judge_statuses(viewer.id, ids) if viewer else {}
    hosted = {key for key, _, _ in await communities.hosted(session, viewer.id)} if viewer else set()
    joined = await communities.joined_ids(session, viewer.id) if viewer else set()
    named = await communities.names(session, {row.community_id for row in rows if row.community_id})
    curators = [row.curator_id for row in rows if row.curator_id]
    followed = await follows.followed(session, viewer.id, curators) if viewer else set()
    now = datetime.now(UTC)
    out = []
    for row in rows:
        community = None
        if row.community_id:
            slug, name = named[row.community_id]
            community = CommunityRef(id=row.community_id, slug=slug, name=name)
        member = row.community_id in joined
        judge = judging_in.get(row.id)
        ballot = ballots.get(row.id)
        phase = phase_of(row, now)
        block = entry_block(
            row,
            viewer,
            member=member,
            follows=row.curator_id in followed,
            judge=judge in SITTING,
            own_entries=own.get(row.id, 0),
            participants=participants.get(row.id, 0),
        )
        can_vote = (
            viewer is not None
            and ballot is None
            and row.status == ContestStatus.PUBLISHED
            and phase == "voting"
            and row.judging in WITH_BALLOTS
            # In mixed judging a judge has their say through the marks alone.
            and not (row.judging == Judging.MIXED and judge in SITTING)
            and (row.scope != ContestScope.COMMUNITY or member)
        )
        standing = Viewing(
            entries=counts.get(row.id, 0),
            participants=participants.get(row.id, 0),
            my_entries=own.get(row.id, 0),
            ballot=BallotOut.of(ballot) if ballot else None,
            can_manage=manages(row, viewer, hosted=row.community_id in hosted),
            enter_block=block,
            can_vote=can_vote,
            judge_status=JudgeStatus(judge) if judge else None,
            can_offer_to_judge=await judging.may_offer(
                session,
                viewer,
                row,
                manages=manages(row, viewer, hosted=row.community_id in hosted),
                member=member,
                own_entries=own.get(row.id, 0),
                judge=judge,
            ),
            community=community,
        )
        out.append(ContestOut.of(row, phase=phase, announced=announced(row, now), viewer=standing))
    return out


async def _view(session: AsyncSession, slug: str, viewer: User | None) -> ContestOut:
    contest = await ContestRepository(session).by_slug(slug)
    if contest is None:
        raise NotFound("Конкурс не знайдено.")
    await session.refresh(contest, ["category", "curator"])
    return (await _views(session, [contest], viewer))[0]


async def listing(
    session: AsyncSession,
    viewer: User | None,
    *,
    phase: str | None,
    mine: bool,
    limit: int,
    offset: int,
    q: str = "",
    scope: str | None = None,
    category: str | None = None,
    community: str | None = None,
    judging: bool = False,
) -> tuple[list[ContestOut], int]:
    if (mine or judging) and viewer is None:
        return [], 0
    community_id = None
    if community:
        community_id = await communities.find_id(session, viewer, community)
        if community_id is None:
            return [], 0
    rows, total = await ContestRepository(session).search(
        viewer.id if mine and viewer else None,
        phase,
        datetime.now(UTC),
        limit,
        offset,
        viewer=viewer.id if viewer else None,
        q=q,
        scope=scope,
        category=category,
        community=community_id,
        judging=judging,
    )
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
    announce = contest.results_announce_at
    if announce and contest.voting_close_at and announce < contest.voting_close_at:
        message = "Результати оголошують не раніше, ніж закінчиться голосування чи суддівство."
        raise Invalid(message, "bad_dates", {"results_announce_at": message})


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


async def _check_panel(session: AsyncSession, contest: Contest) -> None:
    """A jury's contest goes out only when every invited judge has answered and someone agreed."""
    statuses = [row.status for row in await ContestRepository(session).judges(contest.id)]
    if JudgeStatus.INVITED in statuses:
        raise Invalid("Ще не всі запрошені судді підтвердили участь.", "judges_pending")
    if JudgeStatus.ACCEPTED not in statuses:
        raise Invalid("Потрібен щонайменше один суддя, який погодився.", "no_judges")


async def _require_right(session: AsyncSession, user: User, contest: Contest, *, publishing: bool) -> None:
    """May such a contest be organised? Asked at creation and again at publication."""
    repository = ContestRepository(session)
    if contest.scope == ContestScope.COMMUNITY:
        if contest.community_id is None:
            message = "Обери спільноту."
            raise Invalid(message, "community_required", {"community_slug": message})
        if not administers(user) and not await _hosted(session, contest, user):
            raise Forbidden("Конкурс у спільноті створюють власник та адміністратори.", "not_host")
    elif contest.scope == ContestScope.OFFICIAL:
        if Permission.CONTEST_OFFICIAL not in permissions_of(user):
            raise Forbidden("Офіційні конкурси створює лише адміністрація.", "not_official")
    elif contest.scope == ContestScope.FOLLOWERS:
        assert contest.curator_id is not None
        level = await repository.organizer_level(contest.curator_id)
        if level is None:
            raise Forbidden("Спершу отримай кваліфікацію організатора.", "not_organizer")
        if publishing and level == QualificationLevel.BASIC:
            running = await repository.running_followers_contests(contest.curator_id, datetime.now(UTC))
            if running >= BASIC_RUNNING_LIMIT:
                message = f"Одночасно можна вести {BASIC_RUNNING_LIMIT} конкурси для підписників."
                raise Conflict(message, "organizer_limit")


async def _community_id(session: AsyncSession, user: User, slug: str | None) -> uuid.UUID | None:
    if slug is None:
        return None
    found = await communities.find_id(session, user, slug)
    if found is None:
        raise NotFound("Спільноту не знайдено.")
    return found


async def _check_category(session: AsyncSession, category_id: str | None) -> None:
    if category_id and not await ContestRepository(session).is_category(category_id):
        message = "Такої категорії немає."
        raise Invalid(message, "bad_category", {"category_id": message})


async def create(session: AsyncSession, user: User, body: ContestCreate) -> ContestOut:
    communities.require_public_profile(user)
    slug = f"{slugify(body.title, 'konkurs', 80)}-{secrets.token_hex(3)}"
    values = body.model_dump(exclude={"community_slug", "judges"})
    contest = Contest(slug=slug, curator_id=user.id, **values)
    if body.scope == "community":
        contest.community_id = await _community_id(session, user, body.community_slug)
    await _require_right(session, user, contest, publishing=False)
    await _check_category(session, contest.category_id)
    _check(contest)
    await ContestRepository(session).add(contest)
    if contest.judging in WITH_JURY:
        # One refused judge refuses the whole draft: nothing is committed yet.
        for judge_slug in dict.fromkeys(body.judges):
            await judging.invite(session, user, contest, judge_slug)
    await session.commit()
    return await _view(session, slug, user)


async def update(session: AsyncSession, user: User, slug: str, body: ContestUpdate) -> ContestOut:
    contest = await managed(session, user, slug)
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
        if not administers(user):
            raise Forbidden("Кураторство передає тільки адміністратор.", "admin_only")
        profile = await publications.author(session, wanted)
        audit.record(session, user, "contest.transfer", "contest", contest.id, contest.title, to=wanted)
        contest.curator_id = profile.user_id
    community = changes.pop("community_slug", None)
    if community is not None:
        changes["community_id"] = await _community_id(session, user, community)
    changes = {name: value for name, value in changes.items() if value != getattr(contest, name)}
    if published and {"scope", "community_id"} & set(changes):
        raise Conflict("Область доступу опублікованого конкурсу не змінюють.", "locked")

    if published and await ContestRepository(session).has_entries(contest.id):
        if locked := [name for name in LOCKED if name in changes]:
            message = "Після першої заявки бали, ліміти й порядок оцінювання не змінюються."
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
    if contest.scope != ContestScope.COMMUNITY:
        contest.community_id = None
    _check(contest)
    if {"scope", "community_id"} & set(changes):
        await _require_right(session, user, contest, publishing=False)
    if "category_id" in changes:
        await _check_category(session, contest.category_id)
    if "judging" in changes and contest.judging not in WITH_JURY:
        await judging.dissolve(session, contest)
    if published:
        _check_complete(contest)
        if contest.judging in WITH_JURY:
            # Marks cannot be weighed without criteria.
            contest.criteria = contest.criteria or DEFAULT_CRITERIA
        if "judging" in changes and contest.judging in WITH_JURY:
            await _check_panel(session, contest)
        await audience.schedule(session, contest)
        if TELLING & set(changes):
            concerned = await audience.involved(session, contest.id)
            await audience.tell(session, contest, concerned, NotificationKind.CONTEST_CHANGED, user.id)
    if changes:
        fields = sorted(changes)
        audit.record(session, user, "contest.update", "contest", contest.id, contest.title, fields=fields)
    await session.commit()
    return await _view(session, slug, user)


async def publish(session: AsyncSession, user: User, slug: str) -> ContestOut:
    contest = await managed(session, user, slug)
    if contest.status != ContestStatus.DRAFT:
        raise Conflict("Опублікувати можна тільки чернетку.", "not_draft")
    _check_complete(contest)
    closes = contest.submissions_close_at
    if closes is not None and closes <= datetime.now(UTC):
        message = "Прийом уже мав би закінчитися. Зміни строки."
        raise Invalid(message, "past", {"submissions_close_at": message})
    await _require_right(session, user, contest, publishing=True)
    if contest.judging in WITH_JURY:
        await _check_panel(session, contest)
        contest.criteria = contest.criteria or DEFAULT_CRITERIA
    contest.status = ContestStatus.PUBLISHED
    await audience.schedule(session, contest)
    audit.record(session, user, "contest.publish", "contest", contest.id, contest.title, scope=contest.scope)
    await session.commit()
    return await _view(session, slug, user)


async def cancel(session: AsyncSession, user: User, slug: str) -> ContestOut:
    contest = await managed(session, user, slug)
    if contest.status != ContestStatus.PUBLISHED or phase_of(contest, datetime.now(UTC)) == "finished":
        raise Conflict("Скасувати можна тільки опублікований незавершений конкурс.", "not_running")
    contest.status = ContestStatus.CANCELLED
    concerned = await audience.involved(session, contest.id)
    await audience.tell(session, contest, concerned, NotificationKind.CONTEST_CANCELLED, user.id)
    audit.record(session, user, "contest.cancel", "contest", contest.id, contest.title)
    await session.commit()
    return await _view(session, slug, user)


async def delete(session: AsyncSession, user: User, slug: str) -> None:
    contest = await managed(session, user, slug)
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
    runs = await _manages(session, contest, viewer)
    phase = phase_of(contest, datetime.now(UTC))
    # Anonymous judging keeps the poems shut until the results, so no judge can look up who wrote one.
    hidden = contest.judging == Judging.JURY and contest.anonymous and not announced(contest)
    sealed = (phase in ("upcoming", "submissions") or hidden) and not runs
    # In mixed judging readers have to read in order to vote, so anonymity hides the names instead.
    nameless = contest.judging == Judging.MIXED and contest.anonymous and not announced(contest)
    if sealed and viewer is None:
        return [], 0
    voting = phase == "voting"
    # Its own order for every viewer, so that no entry is always read first.
    shuffle = f"{contest.id}:{viewer.id if viewer else 'visitor'}" if voting else None
    rows, total = await ContestRepository(session).entries_page(
        contest.id,
        everything=runs,
        own_only=sealed,
        viewer=viewer.id if viewer else None,
        shuffle=shuffle,
        limit=limit,
        offset=offset,
    )
    mine = viewer.id if viewer else None
    return [
        EntryOut.of(row, mine=row.author_id == mine, manages=runs, nameless=nameless) for row in rows
    ], total


async def _entry_view(session: AsyncSession, contest: Contest, entry_id: uuid.UUID, user: User) -> EntryOut:
    entry = await ContestRepository(session).entry(contest.id, entry_id)
    if entry is None:
        raise NotFound("Заявку не знайдено.")
    runs = await _manages(session, contest, user)
    return EntryOut.of(entry, mine=entry.author_id == user.id, manages=runs)


async def add_entry(session: AsyncSession, user: User, slug: str, body: EntryCreate) -> EntryOut:
    """The first poem is the registration. Everything is checked under the contest's lock."""
    contest = await _visible(session, user, slug, lock=True)
    repository = ContestRepository(session)
    own = await repository.entries_of(contest.id, user.id)
    participants = await repository.participants(contest.id)
    judge = await repository.judge(contest.id, user.id)
    member = contest.community_id is not None and bool(
        await communities.members_among(session, contest.community_id, [user.id])
    )
    followed = await follows.followed(session, user.id, [contest.curator_id] if contest.curator_id else [])
    # A removed entry still counts, so removal is not a way to send another.
    block = entry_block(
        contest,
        user,
        member=member,
        follows=contest.curator_id in followed,
        judge=judge is not None and judge.status in SITTING,
        own_entries=len(own),
        participants=len(participants),
    )
    if block is not None:
        error = Conflict if block in ("closed", "limit_reached", "full") else Forbidden
        raise error(BLOCK_MESSAGES[block], block)
    _same_title(own, body.title)
    # Whoever takes part no longer asks to judge.
    await judging.withdraw_offer(session, contest, user.id)
    entry = ContestEntry(id=uuid.uuid4(), contest_id=contest.id, author_id=user.id, **body.model_dump())
    await repository.add(entry)
    if not own:
        await audience.tell(session, contest, [user.id], NotificationKind.CONTEST_JOINED)
        limit = contest.max_participants
        if limit is not None and len(participants) + 1 >= limit and contest.curator_id:
            organiser = [contest.curator_id]
            await audience.tell(session, contest, organiser, NotificationKind.CONTEST_FULL, user.id)
    await session.commit()
    return await _entry_view(session, contest, entry.id, user)


async def _entry(session: AsyncSession, contest: Contest, entry_id: uuid.UUID, user: User) -> ContestEntry:
    """An entry the user may act on: their own, or any for those who run the contest."""
    entry = await ContestRepository(session).entry(contest.id, entry_id)
    if entry is None:
        raise NotFound("Заявку не знайдено.")
    if entry.author_id != user.id and not await _manages(session, contest, user):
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
    runs = await _manages(session, contest, user)
    taking_back = own and entry.status == EntryStatus.ACTIVE
    if taking_back and phase_of(contest, datetime.now(UTC)) == "submissions":
        _require_phase(contest, "submissions")
        await ContestRepository(session).remove(entry)
    else:
        if not runs:
            raise Conflict("Забрати твір можна лише до кінця прийому.", "closed")
        _require_phase(contest, "upcoming", "submissions", "voting")
        if not reason:
            message = "Напиши причину."
            raise Invalid(message, "reason_required", {"reason": message})
        entry.status, entry.removed_reason = EntryStatus.REMOVED, reason
        audit.record(session, user, "contest.entry_remove", "contest", contest.id, entry.title, reason=reason)
        await notify(
            session,
            [entry.author_id],
            None,
            NotificationKind.MODERATION,
            group=f"entry_removed:{entry.id}",
            subject=f"твір «{entry.title}» знято з конкурсу «{contest.title}»",
            note=reason,
            link=f"/contests/{contest.slug}",
        )
    await session.commit()


# Voting and results


async def vote(session: AsyncSession, user: User, slug: str, body: Ballot) -> ContestOut:
    contest = await _visible(session, user, slug, lock=True)
    _require_phase(contest, "voting")
    if contest.judging not in WITH_BALLOTS:
        raise Conflict("Переможців цього конкурсу визначає журі.", "jury_contest")
    if contest.judging == Judging.MIXED:
        judge = await ContestRepository(session).judge(contest.id, user.id)
        if judge is not None and judge.status in SITTING:
            raise Forbidden("Суддя оцінює роботи в журі й не голосує.", "judge")
    if contest.scope == ContestScope.COMMUNITY and not (
        contest.community_id and await communities.members_among(session, contest.community_id, [user.id])
    ):
        raise Forbidden("Голосують лише учасники спільноти.", "not_member")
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
    await honours.refresh(session, user.id)
    await session.commit()
    return await _view(session, slug, user)


Standing = tuple[ContestEntry, float, int, int, int | None]


async def _count(session: AsyncSession, contest: Contest) -> dict[str, Any]:
    """The outcome as it stands now: from the jury's marks, the readers' ballots, or both."""
    repository = ContestRepository(session)
    entries = await repository.active_entries(contest.id)
    ballots = await repository.ballots(contest.id)
    score: dict[uuid.UUID, list[float]] = {entry.id: [0, 0, 0] for entry in entries}
    if contest.judging in WITH_BALLOTS:
        if contest.judging == Judging.MIXED:
            # Someone who voted and was made a judge afterwards is counted once, by their marks.
            sitting = set(await judging.accepted(session, contest.id))
            ballots = [ballot for ballot in ballots if ballot.user_id not in sitting]
        worth = (contest.points_first, contest.points_second, contest.points_third)
        for ballot in ballots:
            chosen = (ballot.first_entry_id, ballot.second_entry_id, ballot.third_entry_id)
            for position, chosen_id in enumerate(chosen):
                if chosen_id is None or chosen_id not in score:
                    continue
                score[chosen_id][0] += worth[position]
                if position < 2:
                    score[chosen_id][position + 1] += 1
    if contest.judging in WITH_JURY:
        marks = await judging.jury_marks(session, contest)
        # Out of 100 both ways. The readers' favourite has all 100 of their part.
        most = max((row[0] for row in score.values()), default=0)
        for entry_id, row in score.items():
            mark = float(marks.get(entry_id, 0))
            if contest.judging == Judging.MIXED:
                readers = row[0] * 100 / most if most else 0
                mark = round(mark * JURY_SHARE + readers * (1 - JURY_SHARE), 2)
            row[0] = mark
    # The sort is stable, so entries that tie stay in the order they came in.
    ordered = sorted(entries, key=lambda entry: score[entry.id], reverse=True)
    rows = []
    previous, place = None, 0
    for number, entry in enumerate(ordered, start=1):
        points, firsts, seconds = score[entry.id]
        if score[entry.id] != previous:
            previous, place = score[entry.id], number
        rows.append(
            {
                "entry": str(entry.id),
                "points": points,
                "firsts": int(firsts),
                "seconds": int(seconds),
                "place": place if points else None,
            }
        )
    return {"ballots": len(ballots), "rows": rows}


async def standings_of(session: AsyncSession, contest: Contest) -> tuple[list[Standing], int]:
    """(entry, points, first places, second places, place), best first. Ties share a place. Once judging
    has closed this is the frozen outcome, less the entries that no longer exist."""
    frozen = contest.standings or await _count(session, contest)
    entries = {str(e.id): e for e in await ContestRepository(session).active_entries(contest.id)}
    found: list[Standing] = [
        (entries[r["entry"]], r["points"], r["firsts"], r["seconds"], r["place"])
        for r in frozen["rows"]
        if r["entry"] in entries
    ]
    return found, frozen["ballots"]


async def close_voting(session: AsyncSession, contest_id: uuid.UUID) -> str:
    """When voting or judging is over: freezes the outcome, once; and once the announcement day has come,
    tells the participants, once. Awards wait for the curator. The caller commits."""
    repository = ContestRepository(session)
    contest = await repository.by_id(contest_id, lock=True)
    if contest is None or contest.status != ContestStatus.PUBLISHED:
        return "no such contest"
    if phase_of(contest, datetime.now(UTC)) != "finished":
        return "voting is not over"
    if contest.standings is None:
        contest.standings = await _count(session, contest)
    if contest.results_at is not None:
        return "already announced"
    if not announced(contest):
        return "frozen, waiting for the announcement day"
    contest.results_at = datetime.now(UTC)
    recipients = {row.author_id for row in await repository.active_entries(contest.id)}
    await audience.tell(session, contest, recipients, NotificationKind.CONTEST_RESULTS)
    for user_id in sorted(recipients):
        await honours.refresh(session, user_id)
    return f"announced: {len(recipients)}"


async def _may_read_results(session: AsyncSession, viewer: User | None, contest: Contest) -> bool:
    """Whether the viewer runs the contest. Refuses those who may not see the outcome yet, or at all."""
    if contest.status != ContestStatus.PUBLISHED or phase_of(contest, datetime.now(UTC)) != "finished":
        raise Conflict("Результати зʼявляться після кінця голосування.", "not_finished")
    if await _manages(session, contest, viewer):
        return True
    if not announced(contest):
        raise Conflict("Результати ще не оголошені.", "not_announced")
    if contest.results_visibility == ResultsVisibility.PARTICIPANTS:
        repository = ContestRepository(session)
        inside = viewer is not None and (
            viewer.id in await repository.participants(contest.id)
            or (
                (judge := await repository.judge(contest.id, viewer.id)) is not None
                and judge.status != JudgeStatus.REQUESTED
            )
        )
        if not inside:
            raise Forbidden("Результати цього конкурсу бачать лише учасники.", "participants_only")
    return False


async def results(session: AsyncSession, viewer: User | None, slug: str) -> ResultsOut:
    """Nobody, the curator included, sees points or places before voting closes."""
    contest = await _visible(session, viewer, slug)
    runs = await _may_read_results(session, viewer, contest)
    if contest.standings is None or (contest.results_at is None and announced(contest)):
        await close_voting(session, contest.id)
        await session.commit()
    standings, ballots = await standings_of(session, contest)
    mine = viewer.id if viewer else None
    items = [
        ResultOut(
            place=place,
            points=points,
            first_places=firsts,
            second_places=seconds,
            entry=EntryOut.of(entry, mine=entry.author_id == mine, manages=runs),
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
    contest = await managed(session, user, slug)
    if contest.status != ContestStatus.PUBLISHED or phase_of(contest, datetime.now(UTC)) != "finished":
        raise Conflict("Результати підтверджують після кінця голосування.", "not_finished")
    if contest.standings is None:
        contest.standings = await _count(session, contest)
    return contest


def default_title(decision: Decision) -> str:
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
    standings, _ = await standings_of(session, contest)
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
    standings, _ = await standings_of(session, contest)
    entries = {entry.id: (entry, points) for entry, points, *_ in standings}
    curator = await users.get(session, contest.curator_id) if contest.curator_id else None
    # A community's contest may be run by a host who is not its curator.
    issuer = curator.profile.alias if curator else user.profile.alias
    counts = len({entry.author_id for entry, *_ in standings}) >= MIN_AUTHORS

    wanted: dict[str, dict[str, Any]] = {}
    recorded: list[dict[str, Any]] = []

    def want(entry: ContestEntry, points: float, decision: dict[str, Any], title: str) -> None:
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
            points=round(points),
            entry_title=entry.title,
            contest_id=contest.id,
            contest_title=contest.title,
            issuer=issuer,
            counts=counts,
        )
        recorded.append(decision)

    for decision in body.decisions:
        found = entries.get(decision.entry_id)
        if found is None:
            raise Invalid("Такої чинної заявки в конкурсі немає.", "bad_entry")
        entry, points = found
        if decision.nomination and contest.nominations and decision.nomination not in contest.nominations:
            raise Invalid("Такої номінації в конкурсі немає.", "bad_nomination")
        if entry.author_id in (contest.curator_id, user.id):
            raise Forbidden("Організатор не може нагородити власний твір.", "self_award")
        if (decision.kind == "place") != (decision.place is not None):
            raise Invalid("Місце вказують тільки для нагороди за місце.", "bad_place")
        want(entry, points, decision.model_dump(mode="json"), decision.title or default_title(decision))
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
    if contest.results_confirmed_at is None:
        return []
    await _may_read_results(session, viewer, contest)
    return await awards.of_contest_public(session, contest.id, contest.slug)


# The jury


async def judges(session: AsyncSession, viewer: User | None, slug: str) -> list[JudgeOut]:
    contest = await _visible(session, viewer, slug)
    return await judging.panel(session, contest, manages=await _manages(session, contest, viewer))


async def invite_judge(session: AsyncSession, user: User, slug: str, judge_slug: str) -> None:
    contest = await managed(session, user, slug)
    await judging.invite(session, user, contest, judge_slug)
    await session.commit()


async def answer_invitation(session: AsyncSession, user: User, slug: str, accept: bool) -> None:
    contest = await _visible(session, user, slug, lock=True)
    await judging.answer(session, user, contest, accept)
    await session.commit()


async def offer_to_judge(session: AsyncSession, user: User, slug: str) -> None:
    contest = await _visible(session, user, slug, lock=True)
    member = contest.community_id is not None and bool(
        await communities.members_among(session, contest.community_id, [user.id])
    )
    runs = await _manages(session, contest, user)
    await judging.offer(session, user, contest, manages=runs, member=member)
    await session.commit()


async def remove_judge(session: AsyncSession, user: User, slug: str, judge_slug: str) -> None:
    contest = await managed(session, user, slug)
    await judging.remove(session, user, contest, judge_slug)
    await session.commit()


async def judging_queue(session: AsyncSession, user: User, slug: str) -> list[AssignedEntry]:
    contest = await _visible(session, user, slug, lock=True)
    found = await judging.queue(session, user, contest)
    await session.commit()
    return found


async def score_entry(
    session: AsyncSession, user: User, slug: str, entry_id: uuid.UUID, body: ScoreInput
) -> AssignedEntry:
    contest = await _visible(session, user, slug, lock=True)
    return await judging.score(session, user, contest, entry_id, body)


async def score_sheet(session: AsyncSession, user: User, slug: str) -> list[SheetRow]:
    contest = await _visible(session, user, slug)
    return await judging.sheet(session, user, contest, manages=await _manages(session, contest, user))


# Jobs. Handlers must not commit.


async def announce_job(session: AsyncSession, contest_id: uuid.UUID) -> str:
    contest = await ContestRepository(session).by_id(contest_id)
    if contest is None or contest.status != ContestStatus.PUBLISHED:
        return "no such contest"
    recipients = await audience.audience(session, contest)
    await audience.tell(session, contest, recipients, NotificationKind.CONTEST_PUBLISHED)
    return f"told: {len(recipients)}"


async def closing_job(session: AsyncSession, contest_id: uuid.UUID) -> str:
    """To those it is news to and who have not entered. Not for the platform's: that would be everyone."""
    repository = ContestRepository(session)
    contest = await repository.by_id(contest_id)
    if contest is None or contest.status != ContestStatus.PUBLISHED or contest.submissions_close_at is None:
        return "no such contest"
    left = contest.submissions_close_at - datetime.now(UTC)
    if contest.scope == ContestScope.OFFICIAL or not timedelta(0) < left <= audience.CLOSING_NOTICE:
        return "not the time"
    recipients = await audience.audience(session, contest) - await repository.participants(contest.id)
    await audience.tell(session, contest, recipients, NotificationKind.CONTEST_CLOSING)
    return f"told: {len(recipients)}"


async def judging_job(session: AsyncSession, contest_id: uuid.UUID) -> str:
    contest = await ContestRepository(session).by_id(contest_id, lock=True)
    if contest is None or contest.status != ContestStatus.PUBLISHED or contest.judging not in WITH_JURY:
        return "no jury"
    if phase_of(contest, datetime.now(UTC)) != "voting":
        return "judging is not open"
    await judging.assign(session, contest)
    sitting = await judging.accepted(session, contest.id)
    await audience.tell(session, contest, sitting, NotificationKind.CONTEST_JUDGING)
    return f"told: {len(sitting)}"
