"""A person's Sparks and ways to earn them, and the administrator's view of everyone's."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Query

from app.api.dependencies import SessionDep, UserDep
from app.api.schemas import Page
from app.modules.wallet import rewards, service
from app.modules.wallet.models import TransactionKind
from app.modules.wallet.schemas import (
    Adjustment,
    BalanceOut,
    LetterIn,
    LetterOut,
    PaidOut,
    RewardsOut,
    SpinIn,
    SpinOut,
    TransactionOut,
    WalletOut,
    WinOut,
)

router = APIRouter()

Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get("/me/wallet", tags=["economy"])
async def overview(user: UserDep, session: SessionDep) -> WalletOut:
    return await rewards.wallet_overview(session, user)


@router.get("/me/wallet/transactions", tags=["economy"])
async def history(
    user: UserDep,
    session: SessionDep,
    kind: TransactionKind | None = None,
    direction: Literal["in", "out"] | None = None,
    limit: Limit = 30,
    offset: Offset = 0,
) -> Page[TransactionOut]:
    items, total = await service.history(session, user, kind, direction, limit, offset)
    return Page(items=items, total=total)


@router.get("/me/rewards", tags=["economy"])
async def my_rewards(user: UserDep, session: SessionDep) -> RewardsOut:
    return await rewards.overview(session, user)


@router.post("/me/rewards/daily", tags=["economy"])
async def claim_daily(user: UserDep, session: SessionDep) -> PaidOut:
    return PaidOut(paid=await rewards.claim_daily(session, user))


@router.post("/me/rewards/achievements/{code}", tags=["economy"])
async def claim_achievement(code: str, user: UserDep, session: SessionDep) -> PaidOut:
    return PaidOut(paid=await rewards.claim_achievement(session, user, code))


@router.post("/me/rewards/lottery", tags=["economy"])
async def play_lottery(user: UserDep, session: SessionDep) -> WinOut:
    return await rewards.play_lottery(session, user)


@router.post("/me/rewards/letter", tags=["economy"])
async def open_letter(body: LetterIn, user: UserDep, session: SessionDep) -> LetterOut:
    return await rewards.open_letter(session, user, body.envelope)


@router.post("/me/rewards/wheel", tags=["economy"])
async def spin_wheel(body: SpinIn, user: UserDep, session: SessionDep) -> SpinOut:
    return await rewards.spin_wheel(session, user, body.request_id)


@router.get("/admin/wallet/transactions", tags=["administration"])
async def all_history(
    actor: UserDep,
    session: SessionDep,
    user_id: uuid.UUID | None = None,
    kind: TransactionKind | None = None,
    limit: Limit = 50,
    offset: Offset = 0,
) -> Page[TransactionOut]:
    items, total = await service.all_history(session, actor, user_id, kind, limit, offset)
    return Page(items=items, total=total)


@router.get("/admin/wallet/{user_id}", tags=["administration"])
async def balance_of(user_id: uuid.UUID, actor: UserDep, session: SessionDep) -> BalanceOut:
    return BalanceOut(balance=await service.balance_of(session, actor, user_id))


@router.post("/admin/wallet/{user_id}/adjustments", tags=["administration"])
async def adjust(user_id: uuid.UUID, body: Adjustment, actor: UserDep, session: SessionDep) -> TransactionOut:
    return await service.adjust(session, actor, user_id, body.amount, body.note, body.request_id)
