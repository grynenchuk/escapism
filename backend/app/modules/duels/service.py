"""The rules of a duel.

A challenge waits three days for an answer. Once accepted, both write; their texts are sealed until
voting, which starts when both are in or when the writing time ends. Readers vote for three days, once
each. A duel in which someone wrote nothing has no winner, and neither has one with too few votes, so
wins cannot be collected from silent or empty duels.
"""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import meaningful_words
from app.modules.audit import service as audit
from app.modules.duels.models import Duel, DuelStatus, DuelText
from app.modules.duels.repository import DuelRepository
from app.modules.duels.schemas import (
    ChallengeIn,
    DuelOut,
    DuelOutcome,
    DuelPhase,
    DuelTextIn,
    DuelTextOut,
    DuelVoteIn,
)
from app.modules.jobs.service import enqueue
from app.modules.publications import service as publications
from app.modules.publications.schemas import AuthorOut
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of

CLOSE_JOB = "duels.close"
ANSWER_TIME = timedelta(days=3)
VOTING_TIME = timedelta(days=3)
MIN_VOTES = 3
MIN_WORDS = 5
MAX_OPEN_CHALLENGES = 3


def phase_of(duel: Duel, submitted: int, now: datetime) -> DuelPhase:
    if duel.status == DuelStatus.DECLINED:
        return "declined"
    if duel.status == DuelStatus.CANCELLED:
        return "cancelled"
    if duel.status == DuelStatus.PENDING:
        return "pending" if now < duel.respond_by else "expired"
    if duel.writing_close_at and now < duel.writing_close_at:
        return "writing"
    if submitted == 2 and duel.voting_close_at and now < duel.voting_close_at:
        return "voting"
    return "finished"


def _moderates(user: User | None) -> bool:
    return user is not None and Permission.COMMENT_MODERATE in permissions_of(user)


def _outcome(
    duel: Duel, submitted: int, counts: dict[uuid.UUID, int]
) -> tuple[DuelOutcome, uuid.UUID | None]:
    if submitted < 2:
        return "no_contest", None
    first, second = counts.get(duel.challenger_id, 0), counts.get(duel.opponent_id, 0)
    if first + second < MIN_VOTES:
        return "few_votes", None
    if first == second:
        return "draw", None
    return "win", duel.challenger_id if first > second else duel.opponent_id


async def _views(session: AsyncSession, rows: Sequence[Duel], viewer: User | None) -> list[DuelOut]:
    repository = DuelRepository(session)
    ids = [row.id for row in rows]
    texts: dict[uuid.UUID, list[DuelText]] = {}
    for text in await repository.texts(ids):
        texts.setdefault(text.duel_id, []).append(text)
    counts = await repository.counts(ids)
    voted = await repository.votes_of(viewer.id, ids) if viewer else {}
    now = datetime.now(UTC)
    out = []
    for duel in rows:
        written = texts.get(duel.id, [])
        phase = phase_of(duel, len(written), now)
        slugs = {duel.challenger_id: duel.challenger.slug, duel.opponent_id: duel.opponent.slug}
        role = None
        if viewer and viewer.id == duel.challenger_id:
            role = "challenger"
        elif viewer and viewer.id == duel.opponent_id:
            role = "opponent"
        votes, outcome, winner = None, None, None
        if phase == "finished":
            own = {user_id: counts.get((duel.id, user_id), 0) for user_id in slugs}
            outcome, won_by = _outcome(duel, len(written), own)
            votes = {slugs[user_id]: count for user_id, count in own.items()}
            winner = slugs[won_by] if won_by else None
        open_to_all = phase in ("voting", "finished")
        out.append(
            DuelOut(
                id=str(duel.id),
                theme=duel.theme,
                message=duel.message,
                phase=phase,
                writing_days=duel.writing_days,
                challenger=AuthorOut.of(duel.challenger),
                opponent=AuthorOut.of(duel.opponent),
                created_at=duel.created_at,
                respond_by=duel.respond_by,
                writing_close_at=duel.writing_close_at,
                voting_close_at=duel.voting_close_at,
                submitted=sorted(slugs[text.author_id] for text in written),
                texts=[
                    DuelTextOut(author_slug=slugs[text.author_id], title=text.title, body=text.body)
                    for text in sorted(written, key=lambda t: t.author_id != duel.challenger_id)
                    if open_to_all or (viewer and text.author_id == viewer.id)
                ],
                my_role=role,
                my_vote=slugs.get(voted[duel.id]) if duel.id in voted else None,
                can_vote=(
                    phase == "voting"
                    and viewer is not None
                    and role is None
                    and viewer.email_verified_at is not None
                    and duel.id not in voted
                ),
                can_moderate=_moderates(viewer) and phase not in ("cancelled", "declined", "expired"),
                votes=votes,
                outcome=outcome,
                winner=winner,
                min_votes=MIN_VOTES,
            )
        )
    return out


async def _found(
    session: AsyncSession, viewer: User | None, duel_id: uuid.UUID, *, lock: bool = False
) -> Duel:
    """A challenge that was not accepted is a matter between the two of them."""
    duel = await DuelRepository(session).get(duel_id, lock=lock)
    if duel is not None:
        theirs = viewer is not None and viewer.id in (duel.challenger_id, duel.opponent_id)
        if duel.status == DuelStatus.ACCEPTED or theirs or _moderates(viewer):
            return duel
    raise NotFound("Дуель не знайдено.")


async def _view(session: AsyncSession, duel: Duel, viewer: User | None) -> DuelOut:
    return (await _views(session, [duel], viewer))[0]


async def _phase(session: AsyncSession, duel: Duel) -> DuelPhase:
    return phase_of(duel, len(await DuelRepository(session).texts([duel.id])), datetime.now(UTC))


async def get(session: AsyncSession, viewer: User | None, duel_id: uuid.UUID) -> DuelOut:
    return await _view(session, await _found(session, viewer, duel_id), viewer)


async def listing(
    session: AsyncSession, viewer: User | None, *, mine: bool, limit: int, offset: int
) -> tuple[list[DuelOut], int]:
    if mine and viewer is None:
        return [], 0
    own = viewer.id if mine and viewer else None
    rows, total = await DuelRepository(session).page(own, limit, offset)
    return await _views(session, rows, viewer), total


async def _schedule(session: AsyncSession, duel: Duel, when: datetime) -> None:
    delay = max(when - datetime.now(UTC), timedelta(0)) + timedelta(minutes=1)
    key = f"{CLOSE_JOB}:{duel.id}:{int(when.timestamp())}"
    await enqueue(session, CLOSE_JOB, {"duel": str(duel.id)}, key, delay)


async def _tell(session: AsyncSession, duel: Duel, to: uuid.UUID, kind: NotificationKind, step: str) -> None:
    """Told in the name of the other side."""
    actor = duel.opponent_id if to == duel.challenger_id else duel.challenger_id
    await notify(session, [to], actor, kind, group=f"duel:{duel.id}:{step}", duel_id=duel.id)


async def challenge(session: AsyncSession, user: User, body: ChallengeIn) -> DuelOut:
    if user.email_verified_at is None:
        raise Forbidden("Щоб викликати на дуель, підтвердь пошту.", "email_unverified")
    if not await publications.is_public_author(session, user.id):
        raise Forbidden("Відкрий свою сторінку автора, щоб викликати на дуель.", "profile_closed")
    opponent = await publications.author(session, body.opponent_slug)
    if opponent.user_id == user.id:
        raise Invalid("Себе викликати не можна.", "self_duel", {"opponent_slug": "Обери іншого автора."})
    if not await publications.is_public_author(session, opponent.user_id):
        raise NotFound("Автора не знайдено.")
    repository = DuelRepository(session)
    now = datetime.now(UTC)
    if await repository.open_between(user.id, opponent.user_id, now):
        raise Conflict("Між вами вже є незавершена дуель.", "duplicate")
    if await repository.open_challenges(user.id, now) >= MAX_OPEN_CHALLENGES:
        raise Conflict(f"Одночасно можна мати {MAX_OPEN_CHALLENGES} незавершені виклики.", "too_many")
    duel = Duel(
        challenger_id=user.id,
        opponent_id=opponent.user_id,
        theme=body.theme,
        message=body.message,
        writing_days=body.writing_days,
        respond_by=now + ANSWER_TIME,
    )
    session.add(duel)
    await session.flush()
    await _tell(session, duel, duel.opponent_id, NotificationKind.DUEL_CHALLENGE, "challenge")
    await session.commit()
    await session.refresh(duel)
    return await _view(session, duel, user)


async def answer(session: AsyncSession, user: User, duel_id: uuid.UUID, *, accept: bool) -> DuelOut:
    duel = await _found(session, user, duel_id, lock=True)
    if user.id != duel.opponent_id:
        raise Forbidden("Відповісти на виклик може тільки той, кого викликали.")
    if await _phase(session, duel) != "pending":
        raise Conflict("На цей виклик уже не можна відповісти.", "closed")
    if accept:
        if not await publications.is_public_author(session, user.id):
            raise Forbidden("Відкрий свою сторінку автора, щоб прийняти виклик.", "profile_closed")
        duel.status = DuelStatus.ACCEPTED
        duel.writing_close_at = datetime.now(UTC) + timedelta(days=duel.writing_days)
        duel.voting_close_at = duel.writing_close_at + VOTING_TIME
        await _schedule(session, duel, duel.writing_close_at)
        await _schedule(session, duel, duel.voting_close_at)
    else:
        duel.status = DuelStatus.DECLINED
    step = "accepted" if accept else "declined"
    await _tell(session, duel, duel.challenger_id, NotificationKind.DUEL_UPDATE, step)
    await session.commit()
    return await _view(session, duel, user)


async def cancel(session: AsyncSession, user: User, duel_id: uuid.UUID) -> DuelOut:
    """The challenger takes back an unanswered call; a moderator may stop any duel."""
    duel = await _found(session, user, duel_id, lock=True)
    phase = await _phase(session, duel)
    if phase in ("cancelled", "declined", "expired"):
        raise Conflict("Дуель уже не триває.", "closed")
    if not (user.id == duel.challenger_id and phase == "pending"):
        if not _moderates(user):
            raise Forbidden("Скасувати можна лише свій виклик, на який ще не відповіли.")
        audit.record(session, user, "duel.cancel", "duel", duel.id, duel.theme)
    participants = [duel.challenger_id, duel.opponent_id]
    was_counted = duel.results_at is not None
    duel.status, duel.results_at, duel.winner_id = DuelStatus.CANCELLED, None, None
    if was_counted:
        await _recount(session, participants)
    await session.commit()
    return await _view(session, duel, user)


async def submit(session: AsyncSession, user: User, duel_id: uuid.UUID, body: DuelTextIn) -> DuelOut:
    duel = await _found(session, user, duel_id, lock=True)
    if user.id not in (duel.challenger_id, duel.opponent_id):
        raise Forbidden("Писати в дуелі можуть тільки її учасники.")
    if await _phase(session, duel) != "writing":
        raise Conflict("Час писати в цій дуелі минув або ще не настав.", "closed")
    if meaningful_words(body.body) < MIN_WORDS:
        message = f"Потрібно щонайменше {MIN_WORDS} слів."
        raise Invalid(message, "too_short", {"body": message})
    repository = DuelRepository(session)
    await repository.put_text(duel.id, user.id, body.title, body.body)
    if len(await repository.texts([duel.id])) == 2:
        # Both are in: readers need not wait for the deadline.
        now = datetime.now(UTC)
        duel.writing_close_at, duel.voting_close_at = now, now + VOTING_TIME
        await _schedule(session, duel, duel.voting_close_at)
    await session.commit()
    return await _view(session, duel, user)


async def vote(session: AsyncSession, user: User, duel_id: uuid.UUID, body: DuelVoteIn) -> DuelOut:
    duel = await _found(session, user, duel_id, lock=True)
    if await _phase(session, duel) != "voting":
        raise Conflict("Зараз голосування не триває.", "closed")
    if user.id in (duel.challenger_id, duel.opponent_id):
        raise Forbidden("Учасники дуелі не голосують.", "own_duel")
    if user.email_verified_at is None:
        raise Forbidden("Щоб голосувати, підтвердь пошту.", "email_unverified")
    choices = {duel.challenger.slug: duel.challenger_id, duel.opponent.slug: duel.opponent_id}
    choice = choices.get(body.author_slug)
    if choice is None:
        raise Invalid("Обери одного з учасників дуелі.", "bad_choice")
    if not await DuelRepository(session).add_vote_once(duel.id, user.id, choice):
        raise Conflict("Твій голос уже прийнято.", "duplicate")
    await _recount(session, [user.id])
    await session.commit()
    return await _view(session, duel, user)


async def _recount(session: AsyncSession, users: list[uuid.UUID]) -> None:
    # Imported here: the honours count duels, so they import this module.
    from app.modules.achievements import service as honours

    for user_id in users:
        await honours.refresh(session, user_id)


async def close(session: AsyncSession, duel_id: uuid.UUID) -> str:
    """Records the result of a finished duel, once. Run by a job; an early run does nothing."""
    repository = DuelRepository(session)
    duel = await repository.get(duel_id, lock=True)
    if duel is None or duel.results_at is not None or duel.status != DuelStatus.ACCEPTED:
        return "nothing to do"
    written = len(await repository.texts([duel.id]))
    if phase_of(duel, written, datetime.now(UTC)) != "finished":
        return "still running"
    counts = await repository.counts([duel.id])
    participants = [duel.challenger_id, duel.opponent_id]
    outcome, winner = _outcome(duel, written, {u: counts.get((duel.id, u), 0) for u in participants})
    duel.results_at, duel.winner_id = datetime.now(UTC), winner
    for user_id in participants:
        await _tell(session, duel, user_id, NotificationKind.DUEL_UPDATE, "result")
    await _recount(session, participants)
    await session.commit()
    return outcome


async def votes_cast(session: AsyncSession, user_id: uuid.UUID) -> int:
    return await DuelRepository(session).votes_cast(user_id)


async def totals(session: AsyncSession, user_id: uuid.UUID) -> tuple[int, int]:
    return await DuelRepository(session).totals(user_id)
