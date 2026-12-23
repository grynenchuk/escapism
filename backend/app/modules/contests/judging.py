"""The jury: invitations, the division of work, independent marks and their sums.

The caller locks the contest's row before any change. Marks are only ever added, and only while judging is
open.
"""

import hashlib
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.modules.achievements import service as honours
from app.modules.audit import service as audit
from app.modules.contests import audience
from app.modules.contests.access import announced, may_offer_to_judge, phase_of
from app.modules.contests.models import (
    WITH_JURY,
    Contest,
    ContestAssignment,
    ContestEntry,
    ContestJudge,
    ContestScope,
    ContestScore,
    ContestStatus,
    JudgeStatus,
    QualificationKind,
    QualificationStatus,
)
from app.modules.contests.repository import ContestRepository
from app.modules.contests.schemas import (
    AssignedEntry,
    CategoryRef,
    Competence,
    EntryOut,
    JudgeOut,
    ScoreInput,
    ScoreOut,
    SheetRow,
    SheetScore,
)
from app.modules.publications import service as publications
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify, retract, settle_request
from app.modules.users.appearance import is_premium
from app.modules.users.models import User

SITTING = (JudgeStatus.INVITED, JudgeStatus.ACCEPTED)
Latest = dict[tuple[uuid.UUID, uuid.UUID], ContestScore]


def latest(scores: Sequence[ContestScore]) -> Latest:
    """The newest saving of each judge for each entry. `scores` come oldest first."""
    return {(row.entry_id, row.judge_id): row for row in scores}


def rounded(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def weighted(marks: Sequence[int], criteria: Sequence[dict[str, Any]]) -> Decimal:
    """Σ(mark / max × weight) / Σ weight, out of 100."""
    pairs = list(zip(marks, criteria, strict=True))
    total = sum((Decimal(mark) * c["weight"] / c["max"] for mark, c in pairs), Decimal(0))
    return rounded(total / sum(c["weight"] for _, c in pairs) * 100)


async def accepted(session: AsyncSession, contest_id: uuid.UUID) -> list[uuid.UUID]:
    rows = await ContestRepository(session).judges(contest_id)
    return [row.user_id for row in rows if row.status == JudgeStatus.ACCEPTED]


async def jury_marks(session: AsyncSession, contest: Contest) -> dict[uuid.UUID, Decimal]:
    """Each entry's mean over the accepted judges who did not step back."""
    sitting = set(await accepted(session, contest.id))
    found: dict[uuid.UUID, list[Decimal]] = {}
    for (entry_id, judge_id), row in latest(await ContestRepository(session).scores(contest.id)).items():
        if judge_id in sitting and not row.recused and row.total is not None:
            found.setdefault(entry_id, []).append(Decimal(str(row.total)))
    return {key: rounded(sum(marks, Decimal(0)) / len(marks)) for key, marks in found.items()}


async def assign(session: AsyncSession, contest: Contest) -> None:
    """Tops up each entry to `judges_per_entry` judges, the least busy first. Safe to repeat; the caller
    commits."""
    wanted = contest.judges_per_entry
    if wanted is None or phase_of(contest, datetime.now(UTC)) != "voting":
        return
    repository = ContestRepository(session)
    sitting = await accepted(session, contest.id)
    pairs = await repository.assignments(contest.id)
    recused = {key for key, row in latest(await repository.scores(contest.id)).items() if row.recused}
    load = {judge: sum(1 for _, other in pairs if other == judge) for judge in sitting}
    for entry in await repository.active_entries(contest.id):
        have = [j for j in sitting if (entry.id, j) in pairs and (entry.id, j) not in recused]
        free = [
            j
            for j in sitting
            if (entry.id, j) not in pairs and (entry.id, j) not in recused and j != entry.author_id
        ]
        free.sort(key=lambda j: (load[j], hashlib.sha256(f"{entry.id}:{j}".encode()).hexdigest()))
        for judge in free[: max(wanted - len(have), 0)]:
            await repository.add(ContestAssignment(contest_id=contest.id, entry_id=entry.id, judge_id=judge))
            load[judge] += 1


async def _entries_for(session: AsyncSession, contest: Contest, judge_id: uuid.UUID) -> list[ContestEntry]:
    repository = ContestRepository(session)
    entries = [e for e in await repository.active_entries(contest.id) if e.author_id != judge_id]
    if contest.judges_per_entry is not None:
        pairs = await repository.assignments(contest.id)
        entries = [e for e in entries if (e.id, judge_id) in pairs]
    # Its own order for every judge.
    return sorted(entries, key=lambda e: hashlib.sha256(f"{e.id}:{judge_id}".encode()).hexdigest())


def _jury_only(contest: Contest) -> None:
    if contest.judging not in WITH_JURY:
        raise Conflict("У цьому конкурсі немає журі.", "no_jury")


def _open_for_changes(contest: Contest) -> None:
    over = contest.status == ContestStatus.PUBLISHED and phase_of(contest, datetime.now(UTC)) == "finished"
    if over or contest.status == ContestStatus.CANCELLED:
        raise Conflict("Суддівство вже завершене.", "closed")


def _log(session: AsyncSession, actor: User, action: str, contest: Contest, **details: object) -> None:
    audit.record(session, actor, action, "contest", contest.id, contest.title, **details)


def _offer_group(contest: Contest, user_id: uuid.UUID) -> str:
    return f"offer:{contest.id.hex}:{user_id.hex}"  # group_key holds 80


async def invite(session: AsyncSession, actor: User, contest: Contest, user_slug: str) -> None:
    """The caller has checked that the actor runs the contest."""
    _jury_only(contest)
    _open_for_changes(contest)
    profile = await publications.author(session, user_slug)
    repository = ContestRepository(session)
    if profile.user_id == contest.curator_id:
        raise Conflict("Організатор не судить власний конкурс.", "organizer")
    if await repository.entries_of(contest.id, profile.user_id):
        raise Conflict("Ця людина подала твір, тож не може судити.", "participant")
    if contest.scope == ContestScope.OFFICIAL and not await repository.may_judge(
        profile.user_id, contest.category_id
    ):
        raise Conflict("Офіційний конкурс судять лише підтверджені судді цієї категорії.", "unqualified")
    row = await repository.judge(contest.id, profile.user_id)
    if row is None:
        row = ContestJudge(
            contest_id=contest.id,
            user_id=profile.user_id,
            invited_by=actor.id,
            status=JudgeStatus.INVITED,
        )
        await repository.add(row)
    elif row.status in SITTING:
        raise Conflict("Цю людину вже запрошено.", "duplicate")
    row.status, row.invited_by, row.responded_at = JudgeStatus.INVITED, actor.id, None
    await settle_request(session, _offer_group(contest, profile.user_id))
    await audience.tell(session, contest, [profile.user_id], NotificationKind.CONTEST_JUDGE_INVITE, actor.id)
    _log(session, actor, "contest.judge_invite", contest, judge=profile.alias)


async def may_offer(
    session: AsyncSession,
    user: User | None,
    contest: Contest,
    *,
    manages: bool,
    member: bool,
    own_entries: int,
    judge: str | None,
) -> bool:
    if user is None or not may_offer_to_judge(
        contest, user, manages=manages, member=member, own_entries=own_entries, judge=judge
    ):
        return False
    return contest.scope != ContestScope.OFFICIAL or await ContestRepository(session).may_judge(
        user.id, contest.category_id
    )


async def offer(session: AsyncSession, user: User, contest: Contest, *, manages: bool, member: bool) -> None:
    """A Premium holder asks to be on the jury. Asking again changes nothing."""
    _jury_only(contest)
    _open_for_changes(contest)
    repository = ContestRepository(session)
    row = await repository.judge(contest.id, user.id)
    if row is not None and row.status == JudgeStatus.REQUESTED:
        return
    if not is_premium(user.profile.premium_until):
        raise Forbidden("Заявка в судді відкривається з Преміумом.", "premium_required")
    allowed = await may_offer(
        session,
        user,
        contest,
        manages=manages,
        member=member,
        own_entries=len(await repository.entries_of(contest.id, user.id)),
        judge=row.status if row else None,
    )
    if not allowed:
        raise Conflict("Подати заявку в судді цього конкурсу не можна.", "cannot_apply")
    if row is None:
        row = ContestJudge(contest_id=contest.id, user_id=user.id, status=JudgeStatus.REQUESTED)
        await repository.add(row)
    row.status, row.invited_by, row.responded_at = JudgeStatus.REQUESTED, None, None
    await notify(
        session,
        [contest.curator_id] if contest.curator_id else [],
        user.id,
        NotificationKind.REQUEST_NEW,
        group=_offer_group(contest, user.id),
        subject=f"заявка в судді конкурсу «{contest.title}»",
        link=f"/contests/{contest.slug}",
    )
    _log(session, user, "contest.judge_offer", contest)


async def withdraw_offer(session: AsyncSession, contest: Contest, user_id: uuid.UUID) -> None:
    row = await ContestRepository(session).judge(contest.id, user_id)
    if row is not None and row.status == JudgeStatus.REQUESTED:
        row.status, row.responded_at = JudgeStatus.DECLINED, datetime.now(UTC)
        await settle_request(session, _offer_group(contest, user_id))


async def dissolve(session: AsyncSession, contest: Contest) -> None:
    """A contest that no longer has a jury keeps no invitations: nobody could answer them, and the
    invited would stay barred from entering."""
    repository = ContestRepository(session)
    for row in await repository.judges(contest.id):
        if row.status == JudgeStatus.REQUESTED:
            row.status = JudgeStatus.DECLINED
            await settle_request(session, _offer_group(contest, row.user_id))
        elif row.status in SITTING:
            row.status = JudgeStatus.REMOVED
            await repository.unassign(contest.id, row.user_id)
            await retract(session, row.user_id, f"{NotificationKind.CONTEST_JUDGE_INVITE}:{contest.id}")


async def answer(session: AsyncSession, user: User, contest: Contest, accept: bool) -> None:
    _jury_only(contest)
    _open_for_changes(contest)
    repository = ContestRepository(session)
    row = await repository.judge(contest.id, user.id)
    if row is not None and row.status == JudgeStatus.REQUESTED and not accept:
        await withdraw_offer(session, contest, user.id)
        return
    # One's own offer is not an invitation: it cannot be accepted by oneself.
    if row is None or row.status not in SITTING:
        raise NotFound("Запрошення не знайдено.")
    if accept and await repository.entries_of(contest.id, user.id):
        raise Conflict("Ти подав твір у цей конкурс, тож не можеш його судити.", "participant")
    row.status = JudgeStatus.ACCEPTED if accept else JudgeStatus.DECLINED
    row.responded_at = datetime.now(UTC)
    if not accept:
        await repository.unassign(contest.id, user.id)
    await retract(session, user.id, f"{NotificationKind.CONTEST_JUDGE_INVITE}:{contest.id}")
    answered = NotificationKind.INVITE_ACCEPTED if accept else NotificationKind.INVITE_DECLINED
    await notify(
        session,
        {who for who in (row.invited_by, contest.curator_id) if who is not None},
        user.id,
        answered,
        group=f"{answered}:judge:{contest.id}",
        subject=f"судити конкурс «{contest.title}»",
        link=f"/contests/{contest.slug}",
    )
    await session.flush()
    await assign(session, contest)
    _log(session, user, "contest.judge_accept" if accept else "contest.judge_decline", contest)


async def remove(session: AsyncSession, actor: User, contest: Contest, user_slug: str) -> None:
    _jury_only(contest)
    _open_for_changes(contest)
    repository = ContestRepository(session)
    for row in await repository.judges(contest.id):
        if row.profile.slug != user_slug or row.status == JudgeStatus.REMOVED:
            continue
        if row.status == JudgeStatus.ACCEPTED:
            await notify(
                session,
                [row.user_id],
                actor.id,
                NotificationKind.MEMBER_REMOVED,
                group=f"judge_removed:{contest.id}",
                subject=f"журі конкурсу «{contest.title}»",
                link=f"/contests/{contest.slug}",
            )
        if row.status == JudgeStatus.REQUESTED:
            await settle_request(session, _offer_group(contest, row.user_id))
            await notify(
                session,
                [row.user_id],
                actor.id,
                NotificationKind.REQUEST_REJECTED,
                group=_offer_group(contest, row.user_id),
                subject=f"заявка в судді конкурсу «{contest.title}»",
                link=f"/contests/{contest.slug}",
            )
        row.status = JudgeStatus.REMOVED
        await repository.unassign(contest.id, row.user_id)
        await retract(session, row.user_id, f"{NotificationKind.CONTEST_JUDGE_INVITE}:{contest.id}")
        await session.flush()
        await assign(session, contest)
        _log(session, actor, "contest.judge_remove", contest, judge=row.profile.alias)
        return
    raise NotFound("Суддю не знайдено.")


async def _competences(session: AsyncSession, user_id: uuid.UUID) -> list[Competence]:
    rows = await ContestRepository(session).qualifications_of(user_id)
    return [
        Competence(
            category=CategoryRef(id=row.category.id, label=row.category.label) if row.category else None
        )
        for row in rows
        if row.kind == QualificationKind.JUDGE and row.status == QualificationStatus.ACTIVE
    ]


async def panel(session: AsyncSession, contest: Contest, *, manages: bool) -> list[JudgeOut]:
    """Everyone sees who accepted; those who run the contest see every invitation and the progress."""
    repository = ContestRepository(session)
    scored = latest(await repository.scores(contest.id)) if manages else {}
    out = []
    for row in await repository.judges(contest.id):
        if not manages and row.status != JudgeStatus.ACCEPTED:
            continue
        assigned = done = None
        if manages and row.status == JudgeStatus.ACCEPTED:
            mine = {e.id for e in await _entries_for(session, contest, row.user_id)}
            assigned = len(mine)
            done = sum(1 for entry_id, judge in scored if judge == row.user_id and entry_id in mine)
        competences = await _competences(session, row.user_id)
        out.append(JudgeOut.of(row, competences, assigned=assigned, scored=done))
    return out


async def _sitting(session: AsyncSession, user: User, contest: Contest) -> None:
    _jury_only(contest)
    row = await ContestRepository(session).judge(contest.id, user.id)
    if row is None or row.status != JudgeStatus.ACCEPTED:
        raise Forbidden("Це можуть лише судді конкурсу.", "not_judge")


def _score_out(row: ContestScore) -> ScoreOut:
    return ScoreOut(
        marks=row.marks,
        total=row.total,
        comment=row.comment,
        recused=row.recused,
        revision=row.revision,
        created_at=row.created_at,
    )


def _assigned(contest: Contest, entry: ContestEntry, score: ContestScore | None) -> AssignedEntry:
    view = EntryOut.of(entry, mine=False, manages=False)
    if contest.anonymous and not announced(contest):
        view = view.model_copy(update={"author": None})
    return AssignedEntry(entry=view, score=_score_out(score) if score else None)


async def queue(session: AsyncSession, user: User, contest: Contest) -> list[AssignedEntry]:
    """The poems this judge is to read, with their own marks and nobody else's. The caller commits."""
    await _sitting(session, user, contest)
    phase = phase_of(contest, datetime.now(UTC))
    if contest.status != ContestStatus.PUBLISHED or phase not in ("voting", "finished"):
        return []
    await assign(session, contest)
    scores = latest(await ContestRepository(session).scores(contest.id))
    return [
        _assigned(contest, entry, scores.get((entry.id, user.id)))
        for entry in await _entries_for(session, contest, user.id)
    ]


async def score(
    session: AsyncSession, user: User, contest: Contest, entry_id: uuid.UUID, body: ScoreInput
) -> AssignedEntry:
    await _sitting(session, user, contest)
    if contest.status != ContestStatus.PUBLISHED or phase_of(contest, datetime.now(UTC)) != "voting":
        raise Conflict("Оцінювати можна лише під час суддівства.", "closed")
    repository = ContestRepository(session)
    entry = await repository.entry(contest.id, entry_id)
    if entry is not None and entry.author_id == user.id:
        raise Forbidden("Власний твір оцінити не можна.", "own_entry")
    await assign(session, contest)
    mine = {e.id for e in await _entries_for(session, contest, user.id)}
    if entry is None or entry_id not in mine:
        raise NotFound("Заявку не знайдено.")
    total = None
    if not body.recused:
        right = len(body.marks) == len(contest.criteria) and all(
            mark <= criterion["max"] for mark, criterion in zip(body.marks, contest.criteria, strict=False)
        )
        if not right:
            raise Invalid("Постав оцінку за кожним критерієм у його межах.", "bad_marks")
        total = float(weighted(body.marks, contest.criteria))
    previous = latest(await repository.scores(contest.id)).get((entry_id, user.id))
    row = ContestScore(
        contest_id=contest.id,
        entry_id=entry_id,
        judge_id=user.id,
        revision=previous.revision + 1 if previous else 1,
        marks=[] if body.recused else body.marks,
        total=total,
        comment=body.comment,
        recused=body.recused,
    )
    await repository.add(row)
    # Someone else is found for a poem a judge stepped back from.
    await assign(session, contest)
    await session.refresh(row)
    out = _assigned(contest, entry, row)
    await honours.refresh(session, user.id)
    await session.commit()
    return out


async def sheet(session: AsyncSession, user: User, contest: Contest, *, manages: bool) -> list[SheetRow]:
    """All marks for those who run the contest, once judging is over; for an author, those of their own
    poems once the results are out, without the judges' names."""
    _jury_only(contest)
    repository = ContestRepository(session)
    over = contest.status == ContestStatus.PUBLISHED and phase_of(contest, datetime.now(UTC)) == "finished"
    if not over or (not manages and not announced(contest)):
        raise Conflict("Оцінки відкриються після суддівства.", "not_finished")
    judges = await repository.judges(contest.id)
    number = {row.user_id: n for n, row in enumerate(judges, start=1)}
    names = {row.user_id: row.profile.alias for row in judges}
    sitting = {row.user_id for row in judges if row.status == JudgeStatus.ACCEPTED}
    history: dict[tuple[uuid.UUID, uuid.UUID], list[ContestScore]] = {}
    for item in await repository.scores(contest.id):
        history.setdefault((item.entry_id, item.judge_id), []).append(item)
    out = []
    for entry in await repository.active_entries(contest.id):
        if not manages and entry.author_id != user.id:
            continue
        rows = [
            SheetScore(
                judge=names[judge_id] if manages else f"Суддя {number[judge_id]}",
                latest=_score_out(saved[-1]),
                history=[_score_out(old) for old in saved[:-1]] if manages else [],
            )
            for (entry_id, judge_id), saved in history.items()
            if entry_id == entry.id and judge_id in sitting and not saved[-1].recused
        ]
        out.append(SheetRow(entry_id=entry.id, title=entry.title, scores=rows))
    return out
