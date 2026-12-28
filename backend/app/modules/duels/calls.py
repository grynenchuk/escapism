"""Open challenges: a theme for anyone who sees it. The first to answer becomes the rival.

Nobody has to be named, so people who know no one here can take part too. A call waits a week, one on one.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.modules.audit import service as audit
from app.modules.duels import service
from app.modules.duels.calls_repository import CallRepository
from app.modules.duels.models import DuelCall
from app.modules.duels.schemas import AnswerIn, CallIn, CallOut, DuelOut
from app.modules.jobs.service import enqueue
from app.modules.publications import service as publications
from app.modules.publications.schemas import AuthorOut
from app.modules.users.models import User

WAITING_TIME = timedelta(days=7)
MAX_CALLS = 3
SHOWN = 50
EXPIRE_JOB = "duels.call_expired"


def _view(call: DuelCall, viewer: User | None) -> CallOut:
    return CallOut(
        id=str(call.id),
        author=AuthorOut.of(call.author),
        theme=call.theme,
        message=call.message,
        writing_days=call.writing_days,
        stake=call.stake,
        created_at=call.created_at,
        expires_at=call.expires_at,
        mine=viewer is not None and viewer.id == call.author_id,
        can_moderate=service.moderates(viewer),
    )


async def _may_duel(session: AsyncSession, user: User) -> None:
    if user.email_verified_at is None:
        raise Forbidden("Щоб вийти на дуель, підтвердь пошту.", "email_unverified")
    if not await publications.is_public_author(session, user.id):
        raise Forbidden("Відкрий свою сторінку автора, щоб вийти на дуель.", "profile_closed")


async def waiting(session: AsyncSession, viewer: User | None) -> list[CallOut]:
    rows = await CallRepository(session).waiting(datetime.now(UTC), SHOWN)
    return [_view(row, viewer) for row in rows]


async def open_call(session: AsyncSession, user: User, body: CallIn) -> CallOut:
    await _may_duel(session, user)
    repository, now = CallRepository(session), datetime.now(UTC)
    if await repository.count_of(user.id, now) >= MAX_CALLS:
        raise Conflict(f"Одночасно можна мати {MAX_CALLS} відкриті виклики.", "too_many")
    call = DuelCall(
        author_id=user.id,
        theme=body.theme,
        message=body.message,
        writing_days=body.writing_days,
        title=body.title,
        body=body.body,
        stake=body.stake,
        expires_at=now + WAITING_TIME,
    )
    if body.body:
        service.check_text(body.body)
    repository.add(call)
    await session.flush()
    if call.stake:
        await service.charge(session, call.id, user, call.stake, call.theme)
        key = f"{EXPIRE_JOB}:{call.id}"
        await enqueue(session, EXPIRE_JOB, {"call": str(call.id)}, key, WAITING_TIME + timedelta(minutes=1))
    await session.commit()
    await session.refresh(call)
    return _view(call, user)


async def answer(session: AsyncSession, user: User, call_id: uuid.UUID, reply: AnswerIn) -> DuelOut:
    await _may_duel(session, user)
    repository = CallRepository(session)
    call = await repository.locked(call_id)
    if (
        call is None
        or call.expires_at <= datetime.now(UTC)
        or not await publications.is_public_author(session, call.author_id)
    ):
        raise NotFound("Цей виклик уже прийняли або відкликали.")
    if call.author_id == user.id:
        raise Invalid("Власний виклик прийняти не можна.", "self_duel")
    await repository.remove(call)
    return await service.meet(session, call, user, reply)


async def take_back(session: AsyncSession, user: User, call_id: uuid.UUID) -> None:
    repository = CallRepository(session)
    call = await repository.locked(call_id)
    if call is None:
        raise NotFound("Цей виклик уже прийняли або відкликали.")
    if call.author_id != user.id:
        if not service.moderates(user):
            raise Forbidden("Відкликати можна лише свій виклик.")
        audit.record(session, user, "duel.call_remove", "duel_call", call.id, call.theme)
    if call.stake:
        await service.pay_back(session, call.id, call.author_id, call.stake, call.theme)
    await repository.remove(call)
    await session.commit()


async def expire(session: AsyncSession, call_id: uuid.UUID) -> str:
    """Nobody answered in time: the stake goes back and the call is gone. Run by a job."""
    repository = CallRepository(session)
    call = await repository.locked(call_id)
    if call is None or call.expires_at > datetime.now(UTC):
        return "nothing to do"
    if call.stake:
        await service.pay_back(session, call.id, call.author_id, call.stake, call.theme)
    await repository.remove(call)
    await session.commit()
    return "expired"
