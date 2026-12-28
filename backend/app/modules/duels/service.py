"""The rules of a duel.

Two people meet, or two teams of two or three (for a challenge to anyone, see `calls`). A challenge waits
three days for an answer; the captain who is called names their own team, and everybody named has to agree.
Then all write, each a text of their own,
sealed until voting, which starts when every text is in or when the writing time ends. A text may still change
until the first vote. Readers vote for a side for three days, once each. A duel in which a side wrote
nothing has no winner, and neither has one with
too few votes, so wins cannot be collected from silent or empty duels.
"""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import meaningful_words
from app.modules.audit import service as audit
from app.modules.duels.models import Duel, DuelCall, DuelMember, DuelStatus, DuelText, Side
from app.modules.duels.repository import DuelRepository
from app.modules.duels.schemas import (
    AnswerIn,
    ChallengeIn,
    DuelMemberOut,
    DuelOut,
    DuelOutcome,
    DuelPhase,
    DuelTextIn,
    DuelTextOut,
    DuelVoteIn,
    MemberIn,
    RankingOut,
    RankingPeriod,
    RankingRow,
    VoterOut,
    VotersOut,
)
from app.modules.jobs.service import enqueue
from app.modules.publications import service as publications
from app.modules.publications.schemas import AuthorOut
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify, retract
from app.modules.users.models import Profile, User
from app.modules.users.permissions import Permission, permissions_of
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind

CLOSE_JOB = "duels.close"
ANSWER_TIME = timedelta(days=3)
VOTING_TIME = timedelta(days=3)
MIN_VOTES = 3
MIN_WORDS = 5
MAX_OPEN_CHALLENGES = 3
RANKED = 50
# In Sparks, for the names of those who voted for one's side.
VOTERS_PRICE = 2000
# Weeks, months and years are counted where the readers are.
ZONE = ZoneInfo("Europe/Kyiv")


def phase_of(duel: Duel, submitted: int, now: datetime) -> DuelPhase:
    """`submitted` is the number of sides with a text."""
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


def moderates(user: User | None) -> bool:
    return user is not None and Permission.COMMENT_MODERATE in permissions_of(user)


def _sides(duel: Duel) -> dict[uuid.UUID, Side]:
    return {member.user_id: Side(member.side) for member in duel.members}


def _member(duel: Duel, user: User | None) -> DuelMember | None:
    return next((row for row in duel.members if user is not None and row.user_id == user.id), None)


def _written(duel: Duel, texts: Sequence[DuelText]) -> int:
    """How many sides have a text."""
    sides = _sides(duel)
    return len({sides[text.author_id] for text in texts if text.author_id in sides})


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


def _captains(duel: Duel) -> tuple[uuid.UUID, uuid.UUID]:
    return duel.challenger_id, duel.opponent_id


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
        sides = _sides(duel)
        submitted = _written(duel, written)
        phase = phase_of(duel, submitted, now)
        slugs = {member.user_id: member.profile.slug for member in duel.members}
        order = [member.user_id for member in duel.members]
        me = _member(duel, viewer)
        captain = viewer is not None and viewer.id in (duel.challenger_id, duel.opponent_id)
        votes, outcome, winner = None, None, None
        if phase in ("voting", "finished"):
            own = {user_id: counts.get((duel.id, user_id), 0) for user_id in _captains(duel)}
            votes = {slugs[user_id]: count for user_id, count in own.items()}
        if phase == "finished":
            outcome, won_by = _outcome(duel, submitted, own)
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
                team_size=duel.team_size,
                stake=duel.stake,
                members=[
                    DuelMemberOut(
                        author=AuthorOut.of(member.profile),
                        side=sides[member.user_id].value,
                        captain=member.user_id in _captains(duel),
                        accepted=member.accepted_at is not None,
                    )
                    for member in duel.members
                ],
                created_at=duel.created_at,
                respond_by=duel.respond_by,
                writing_close_at=duel.writing_close_at,
                voting_close_at=duel.voting_close_at,
                submitted=sorted(slugs[text.author_id] for text in written if text.author_id in slugs),
                texts=[
                    DuelTextOut(author_slug=slugs[text.author_id], title=text.title, body=text.body)
                    for text in sorted(
                        (text for text in written if text.author_id in slugs),
                        key=lambda text: order.index(text.author_id),
                    )
                    if open_to_all or (viewer and text.author_id == viewer.id)
                ],
                my_role=sides[me.user_id].value if me else None,
                can_answer=phase == "pending" and me is not None and me.accepted_at is None,
                can_gather=(
                    phase == "pending"
                    and duel.team_size > 1
                    and captain
                    and me is not None
                    and me.accepted_at is not None
                ),
                my_vote=slugs.get(voted[duel.id]) if duel.id in voted else None,
                can_vote=(
                    phase == "voting"
                    and viewer is not None
                    and me is None
                    and viewer.email_verified_at is not None
                    and duel.id not in voted
                ),
                can_edit=(
                    phase == "voting"
                    and me is not None
                    and any(text.author_id == me.user_id for text in written)
                    and not any(counts.get((duel.id, user_id)) for user_id in _captains(duel))
                ),
                can_moderate=moderates(viewer) and phase not in ("cancelled", "declined", "expired"),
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
    """A challenge that was not accepted is a matter between those who are called."""
    duel = await DuelRepository(session).get(duel_id, lock=lock)
    if duel and (duel.status == DuelStatus.ACCEPTED or _member(duel, viewer) or moderates(viewer)):
        return duel
    raise NotFound("Дуель не знайдено.")


async def _view(session: AsyncSession, duel: Duel, viewer: User | None) -> DuelOut:
    # Read again: who is in it may have just changed.
    await DuelRepository(session).get(duel.id)
    return (await _views(session, [duel], viewer))[0]


async def _phase(session: AsyncSession, duel: Duel) -> DuelPhase:
    texts = await DuelRepository(session).texts([duel.id])
    return phase_of(duel, _written(duel, texts), datetime.now(UTC))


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


async def _tell(
    session: AsyncSession,
    duel: Duel,
    to: Sequence[uuid.UUID],
    actor: uuid.UUID,
    kind: NotificationKind,
    step: str,
) -> None:
    await notify(session, to, actor, kind, group=f"duel:{duel.id}:{step}", duel_id=duel.id)


async def _team(session: AsyncSession, slugs: Sequence[str], taken: set[uuid.UUID]) -> list[Profile]:
    """The authors a captain names, each free to be on this side."""
    team = []
    for slug in slugs:
        person = await publications.author(session, slug)
        if person.user_id in taken:
            message = "Одна людина може бути в дуелі лише раз."
            raise Invalid(message, "twice", {"teammates": message})
        taken.add(person.user_id)
        team.append(person)
    return team


def check_text(body: str) -> None:
    if meaningful_words(body) < MIN_WORDS:
        message = f"Потрібно щонайменше {MIN_WORDS} слів."
        raise Invalid(message, "too_short", {"body": message})


async def charge(session: AsyncSession, ref: uuid.UUID, user: User, stake: int, theme: str) -> None:
    """Takes a stake, once for this duel or call."""
    if not stake:
        return
    if user.email_verified_at is None:
        raise Forbidden("Щоб ставити Іскорки, підтвердь пошту.", "email_unverified")
    await wallet.apply(
        session,
        user.id,
        -stake,
        TransactionKind.PURCHASE,
        "duel_stake",
        f"duel-stake:{ref}:{user.id}",
        f"Ставка на дуель «{theme}»",
    )


async def pay_back(
    session: AsyncSession, ref: uuid.UUID, user_id: uuid.UUID, amount: int, theme: str, *, won: bool = False
) -> None:
    await wallet.apply(
        session,
        user_id,
        amount,
        TransactionKind.REWARD if won else TransactionKind.PURCHASE,
        "duel_win" if won else "duel_refund",
        f"duel-back:{ref}:{user_id}",
        f"{'Виграш у дуелі' if won else 'Повернення ставки'} «{theme}»",
    )


async def _settle(session: AsyncSession, duel: Duel, winner: uuid.UUID | None) -> None:
    """The winner takes both stakes; without one everybody gets their own back. Once."""
    if not duel.stake or duel.stake_settled_at is not None:
        return
    duel.stake_settled_at = datetime.now(UTC)
    paid = [member.user_id for member in duel.members if member.accepted_at is not None]
    if winner is not None:
        await pay_back(session, duel.id, winner, duel.stake * len(paid), duel.theme, won=True)
    else:
        for user_id in paid:
            await pay_back(session, duel.id, user_id, duel.stake, duel.theme)


def _need(slugs: Sequence[str], size: int) -> None:
    if len(slugs) != size - 1:
        message = (
            "У дуелі один на один команди немає."
            if size == 1
            else f"У команді має бути {size} людей разом із тобою."
        )
        raise Invalid(message, "team_size", {"teammates": message})


async def _call(session: AsyncSession, duel: Duel, side: Side, captain: User, team: list[Profile]) -> None:
    session.add_all(DuelMember(duel_id=duel.id, user_id=person.user_id, side=side) for person in team)
    called = [person.user_id for person in team]
    await _tell(session, duel, called, captain.id, NotificationKind.TEAM_INVITE, "team")


async def challenge(session: AsyncSession, user: User, body: ChallengeIn) -> DuelOut:
    if user.email_verified_at is None:
        raise Forbidden("Щоб викликати на дуель, підтвердь пошту.", "email_unverified")
    if not await publications.is_public_author(session, user.id):
        raise Forbidden("Відкрий свою сторінку автора, щоб викликати на дуель.", "profile_closed")
    _need(body.teammates, body.team_size)
    if body.stake and body.team_size > 1:
        raise Invalid("Ставки є лише в дуелях один на один.", "team_stake", {"stake": "Прибери ставку."})
    if body.body:
        check_text(body.body)
    opponent = await publications.author(session, body.opponent_slug)
    if opponent.user_id == user.id:
        raise Invalid("Себе викликати не можна.", "self_duel", {"opponent_slug": "Обери іншого автора."})
    team = await _team(session, body.teammates, {user.id, opponent.user_id})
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
        team_size=body.team_size,
        stake=body.stake,
        # One on one the rival answers with their text, so they get the writing time for it.
        respond_by=now + (timedelta(days=body.writing_days) if body.team_size == 1 else ANSWER_TIME),
    )
    session.add(duel)
    await session.flush()
    session.add(DuelMember(duel_id=duel.id, user_id=user.id, side=Side.CHALLENGER, accepted_at=now))
    session.add(DuelMember(duel_id=duel.id, user_id=opponent.user_id, side=Side.OPPONENT))
    await _call(session, duel, Side.CHALLENGER, user, team)
    await charge(session, duel.id, user, duel.stake, duel.theme)
    if body.body:
        await DuelRepository(session).put_text(duel.id, user.id, body.title or duel.theme, body.body)
    if duel.stake:
        # Nobody may answer: the stake goes back then.
        await _schedule(session, duel, duel.respond_by)
    await _tell(session, duel, [opponent.user_id], user.id, NotificationKind.DUEL_CHALLENGE, "challenge")
    await session.commit()
    return await _view(session, duel, user)


async def _begin(session: AsyncSession, duel: Duel, now: datetime) -> None:
    duel.status = DuelStatus.ACCEPTED
    duel.writing_close_at = now + timedelta(days=duel.writing_days)
    duel.voting_close_at = duel.writing_close_at + VOTING_TIME
    await _schedule(session, duel, duel.writing_close_at)
    await _schedule(session, duel, duel.voting_close_at)


async def meet(session: AsyncSession, call: DuelCall, rival: User, reply: AnswerIn) -> DuelOut:
    """An open challenge is answered: the duel starts at once. Commits."""
    now = datetime.now(UTC)
    if await DuelRepository(session).open_between(call.author_id, rival.id, now):
        raise Conflict("Між вами вже є незавершена дуель.", "duplicate")
    duel = Duel(
        challenger_id=call.author_id,
        opponent_id=rival.id,
        theme=call.theme,
        message=call.message,
        writing_days=call.writing_days,
        team_size=1,
        stake=call.stake,
        respond_by=now,
    )
    session.add(duel)
    await session.flush()
    session.add(DuelMember(duel_id=duel.id, user_id=call.author_id, side=Side.CHALLENGER, accepted_at=now))
    session.add(DuelMember(duel_id=duel.id, user_id=rival.id, side=Side.OPPONENT, accepted_at=now))
    await _begin(session, duel, now)
    await charge(session, duel.id, rival, duel.stake, duel.theme)
    if call.body:
        repository = DuelRepository(session)
        await repository.put_text(duel.id, call.author_id, call.title or call.theme, call.body)
    if reply.body:
        await _write(session, duel, rival.id, reply.title or duel.theme, reply.body, members=2)
    await _tell(session, duel, [call.author_id], rival.id, NotificationKind.DUEL_UPDATE, "accepted")
    await session.commit()
    return await _view(session, duel, rival)


async def _pending(session: AsyncSession, duel: Duel) -> None:
    if await _phase(session, duel) != "pending":
        raise Conflict("На цей виклик уже не можна відповісти.", "closed")


async def answer(
    session: AsyncSession,
    user: User,
    duel_id: uuid.UUID,
    *,
    accept: bool,
    team: Sequence[str] = (),
    reply: AnswerIn | None = None,
) -> DuelOut:
    duel = await _found(session, user, duel_id, lock=True)
    me = _member(duel, user)
    if me is None or user.id == duel.challenger_id:
        raise Forbidden("Відповісти на виклик може тільки той, кого викликали.")
    await _pending(session, duel)
    if accept:
        await _accept(session, user, duel, me, team)
        if user.id == duel.opponent_id:
            await charge(session, duel.id, user, duel.stake, duel.theme)
        if reply and reply.body and duel.status == DuelStatus.ACCEPTED:
            title = reply.title or duel.theme
            await _write(session, duel, user.id, title, reply.body, members=len(duel.members))
    elif user.id == duel.opponent_id:
        duel.status = DuelStatus.DECLINED
        await _settle(session, duel, None)
        others = [member.user_id for member in duel.members]
        await _tell(session, duel, others, user.id, NotificationKind.DUEL_UPDATE, "declined")
    else:
        # The place is free again, and the captain may call somebody else.
        captain = duel.challenger_id if me.side == Side.CHALLENGER else duel.opponent_id
        await DuelRepository(session).remove_member(duel.id, user.id)
        await _tell(session, duel, [captain], user.id, NotificationKind.DUEL_UPDATE, "team_declined")
    await session.commit()
    return await _view(session, duel, user)


async def _accept(session: AsyncSession, user: User, duel: Duel, me: DuelMember, team: Sequence[str]) -> None:
    if me.accepted_at is not None:
        raise Conflict("Ти вже прийняв цей виклик.", "duplicate")
    if not await publications.is_public_author(session, user.id):
        raise Forbidden("Відкрий свою сторінку автора, щоб прийняти виклик.", "profile_closed")
    now = datetime.now(UTC)
    if user.id == duel.opponent_id:
        _need(team, duel.team_size)
        people = await _team(session, team, {member.user_id for member in duel.members})
        await _call(session, duel, Side.OPPONENT, user, people)
        if people:
            # Those just called get as long to answer as their captain had.
            duel.respond_by = now + ANSWER_TIME
    me.accepted_at = now
    agreed = sum(member.accepted_at is not None for member in duel.members)
    everyone = [member.user_id for member in duel.members]
    if agreed == 2 * duel.team_size:
        await _begin(session, duel, now)
        await _tell(session, duel, everyone, user.id, NotificationKind.DUEL_UPDATE, "accepted")
    elif user.id == duel.opponent_id:
        await _tell(
            session, duel, [duel.challenger_id], user.id, NotificationKind.DUEL_UPDATE, "team_gathers"
        )


async def _gathering(session: AsyncSession, user: User, duel_id: uuid.UUID) -> tuple[Duel, Side]:
    duel = await _found(session, user, duel_id, lock=True)
    me = _member(duel, user)
    if me is None or user.id not in _captains(duel) or me.accepted_at is None:
        raise Forbidden("Команду збирає її капітан, коли прийме виклик.")
    await _pending(session, duel)
    return duel, Side(me.side)


async def call_member(session: AsyncSession, user: User, duel_id: uuid.UUID, body: MemberIn) -> DuelOut:
    """A captain fills a place left by someone who declined."""
    duel, side = await _gathering(session, user, duel_id)
    if sum(member.side == side for member in duel.members) >= duel.team_size:
        raise Conflict("У команді вже немає вільних місць.", "full")
    team = await _team(session, [body.slug], {member.user_id for member in duel.members})
    await _call(session, duel, side, user, team)
    duel.respond_by = datetime.now(UTC) + ANSWER_TIME
    await session.commit()
    return await _view(session, duel, user)


async def release_member(session: AsyncSession, user: User, duel_id: uuid.UUID, slug: str) -> DuelOut:
    """A captain frees a place, for instance of someone who does not answer."""
    duel, side = await _gathering(session, user, duel_id)
    found = next((row for row in duel.members if row.profile.slug == slug and row.side == side), None)
    if found is None or found.user_id == user.id:
        raise NotFound("Такої людини у твоїй команді немає.")
    await DuelRepository(session).remove_member(duel.id, found.user_id)
    await retract(session, found.user_id, f"duel:{duel.id}:team")
    await session.commit()
    return await _view(session, duel, user)


async def cancel(session: AsyncSession, user: User, duel_id: uuid.UUID) -> DuelOut:
    """The challenger takes back an unanswered call; a moderator may stop any duel."""
    duel = await _found(session, user, duel_id, lock=True)
    phase = await _phase(session, duel)
    if phase in ("cancelled", "declined", "expired"):
        raise Conflict("Дуель уже не триває.", "closed")
    if not (user.id == duel.challenger_id and phase == "pending"):
        if not moderates(user):
            raise Forbidden("Скасувати можна лише свій виклик, на який ще не відповіли.")
        audit.record(session, user, "duel.cancel", "duel", duel.id, duel.theme)
    await _settle(session, duel, None)
    participants = [member.user_id for member in duel.members]
    was_counted = duel.results_at is not None
    duel.status, duel.results_at, duel.winner_id, duel.outcome = DuelStatus.CANCELLED, None, None, None
    if was_counted:
        await _recount(session, participants)
    await session.commit()
    return await _view(session, duel, user)


async def submit(session: AsyncSession, user: User, duel_id: uuid.UUID, body: DuelTextIn) -> DuelOut:
    duel = await _found(session, user, duel_id, lock=True)
    if _member(duel, user) is None:
        raise Forbidden("Писати в дуелі можуть тільки її учасники.")
    phase = await _phase(session, duel)
    if phase == "writing":
        await _write(session, duel, user.id, body.title, body.body, members=len(duel.members))
    elif phase == "voting":
        await _rewrite(session, duel, user.id, body)
    else:
        raise Conflict("Час писати в цій дуелі минув або ще не настав.", "closed")
    await session.commit()
    return await _view(session, duel, user)


async def _write(
    session: AsyncSession, duel: Duel, author: uuid.UUID, title: str, body: str, *, members: int
) -> None:
    check_text(body)
    repository = DuelRepository(session)
    await repository.put_text(duel.id, author, title, body)
    if len(await repository.texts([duel.id])) == members:
        # All are in: readers need not wait for the deadline.
        now = datetime.now(UTC)
        duel.writing_close_at, duel.voting_close_at = now, now + VOTING_TIME
        await _schedule(session, duel, duel.voting_close_at)


async def _rewrite(session: AsyncSession, duel: Duel, author: uuid.UUID, body: DuelTextIn) -> None:
    """Until the first vote a text may still change; the voting keeps its deadline. The caller holds the
    duel's lock, as `vote` does, so no vote slips in between."""
    repository = DuelRepository(session)
    if await repository.counts([duel.id]):
        raise Conflict("Уже є перший голос: текст більше не змінити.", "voted")
    if all(text.author_id != author for text in await repository.texts([duel.id])):
        raise Conflict("Час писати в цій дуелі минув.", "closed")
    check_text(body.body)
    await repository.put_text(duel.id, author, body.title, body.body)


async def vote(session: AsyncSession, user: User, duel_id: uuid.UUID, body: DuelVoteIn) -> DuelOut:
    duel = await _found(session, user, duel_id, lock=True)
    if await _phase(session, duel) != "voting":
        raise Conflict("Зараз голосування не триває.", "closed")
    if _member(duel, user) is not None:
        raise Forbidden("Учасники дуелі не голосують.", "own_duel")
    if user.email_verified_at is None:
        raise Forbidden("Щоб голосувати, підтвердь пошту.", "email_unverified")
    # A vote for anyone is a vote for their side, kept under its captain.
    captain = {Side.CHALLENGER: duel.challenger_id, Side.OPPONENT: duel.opponent_id}
    choices = {member.profile.slug: captain[Side(member.side)] for member in duel.members}
    choice = choices.get(body.author_slug)
    if choice is None:
        raise Invalid("Обери одного з учасників дуелі.", "bad_choice")
    if not await DuelRepository(session).add_vote_once(duel.id, user.id, choice):
        raise Conflict("Твій голос уже прийнято.", "duplicate")
    await _recount(session, [user.id])
    await session.commit()
    return await _view(session, duel, user)


async def voters(session: AsyncSession, user: User, duel_id: uuid.UUID) -> VotersOut:
    """Who voted for the viewer's side."""
    duel, captain = await _own_side(session, user, duel_id)
    rows = await DuelRepository(session).voters(duel.id, captain)
    bought = await wallet.bought(session, user.id, _voters_key(duel.id, user.id))
    return VotersOut(
        price=VOTERS_PRICE,
        count=len(rows),
        voters=[VoterOut(author=AuthorOut.of(row), public=row.is_public) for row in rows] if bought else None,
    )


async def buy_voters(session: AsyncSession, user: User, duel_id: uuid.UUID) -> VotersOut:
    """A member pays once per duel to see the names, those of later votes included."""
    duel, captain = await _own_side(session, user, duel_id)
    if not await DuelRepository(session).voters(duel.id, captain):
        raise Conflict("За вашу сторону ще ніхто не проголосував.", "no_votes")
    await wallet.apply(
        session,
        user.id,
        -VOTERS_PRICE,
        TransactionKind.PURCHASE,
        "duel_voters",
        _voters_key(duel.id, user.id),
        f"Хто проголосував у дуелі «{duel.theme}»",
    )
    await session.commit()
    return await voters(session, user, duel_id)


def _voters_key(duel_id: uuid.UUID, user_id: uuid.UUID) -> str:
    return f"duel-voters:{duel_id}:{user_id}"


async def _own_side(session: AsyncSession, user: User, duel_id: uuid.UUID) -> tuple[Duel, uuid.UUID]:
    """The duel and the captain under whom the votes for the viewer's side are kept."""
    duel = await _found(session, user, duel_id)
    me = _member(duel, user)
    if me is None:
        raise Forbidden("Це бачать лише учасники дуелі.")
    if await _phase(session, duel) not in ("voting", "finished"):
        raise Conflict("Голосування ще не почалося.", "closed")
    return duel, duel.challenger_id if me.side == Side.CHALLENGER else duel.opponent_id


async def _recount(session: AsyncSession, users: list[uuid.UUID]) -> None:
    # Imported here: the honours count duels, so they import this module.
    from app.modules.achievements import service as honours

    for user_id in users:
        await honours.refresh(session, user_id)


async def close(session: AsyncSession, duel_id: uuid.UUID) -> str:
    """Records the result of a finished duel, once. Run by a job; an early run does nothing."""
    repository = DuelRepository(session)
    duel = await repository.get(duel_id, lock=True)
    if duel is not None and duel.status == DuelStatus.PENDING and duel.respond_by <= datetime.now(UTC):
        await _settle(session, duel, None)
        await session.commit()
        return "expired"
    if duel is None or duel.results_at is not None or duel.status != DuelStatus.ACCEPTED:
        return "nothing to do"
    written = _written(duel, await repository.texts([duel.id]))
    if phase_of(duel, written, datetime.now(UTC)) != "finished":
        return "still running"
    counts = await repository.counts([duel.id])
    outcome, winner = _outcome(duel, written, {u: counts.get((duel.id, u), 0) for u in _captains(duel)})
    duel.results_at, duel.winner_id, duel.outcome = datetime.now(UTC), winner, outcome
    takes = winner
    if outcome == "no_contest" and written == 1:
        # Only one side wrote: the stakes are theirs, though no win is counted.
        sides = _sides(duel)
        texts = await repository.texts([duel.id])
        wrote = next(sides[text.author_id] for text in texts if text.author_id in sides)
        takes = duel.challenger_id if wrote == Side.CHALLENGER else duel.opponent_id
    await _settle(session, duel, takes)
    # Each side is told in the name of the other's captain.
    for side, rival in ((Side.CHALLENGER, duel.opponent_id), (Side.OPPONENT, duel.challenger_id)):
        told = [member.user_id for member in duel.members if member.side == side]
        await _tell(session, duel, told, rival, NotificationKind.DUEL_UPDATE, "result")
    await _recount(session, [member.user_id for member in duel.members])
    await session.commit()
    return outcome


async def votes_cast(session: AsyncSession, user_id: uuid.UUID) -> int:
    return await DuelRepository(session).votes_cast(user_id)


async def totals(session: AsyncSession, user_id: uuid.UUID) -> tuple[int, int]:
    return await DuelRepository(session).totals(user_id)


def _since(period: RankingPeriod) -> datetime | None:
    if period == "all":
        return None
    start = datetime.now(ZONE).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if period == "year":
        start = start.replace(month=1)
    return start.astimezone(UTC)


async def ranking(session: AsyncSession, viewer: User | None, period: RankingPeriod) -> RankingOut:
    """A win brings a point and a draw half of one, to everyone on the side; the themes of the week count
    as well. Duels with too few votes, or without a rival's text, bring nothing."""
    me = viewer.id if viewer else None
    rows = await DuelRepository(session).ranking(_since(period), RANKED, me)
    lines = [
        (
            profile.user_id,
            RankingRow(
                author=AuthorOut.of(profile), place=place, score=wins + draws / 2, wins=wins, draws=draws
            ),
        )
        for profile, place, wins, draws in rows
    ]
    mine = next((line for user_id, line in lines if user_id == me), None)
    return RankingOut(items=[line for _, line in lines[:RANKED]], mine=mine)
