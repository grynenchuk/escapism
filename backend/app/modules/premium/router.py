"""Buying Premium and promotion, and what is promoted now."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.modules.premium import service
from app.modules.premium.schemas import (
    BuyPremium,
    PremiumChronicle,
    PremiumClub,
    PremiumOut,
    PremiumView,
    Promote,
    PromotedOut,
    PromotionsOut,
)

router = APIRouter()


@router.get("/me/premium", tags=["premium"])
async def state(user: UserDep, session: SessionDep) -> PremiumOut:
    return await service.state(session, user)


@router.post("/me/premium", tags=["premium"])
async def buy(body: BuyPremium, user: UserDep, session: SessionDep) -> PremiumOut:
    return await service.buy(session, user, body)


@router.get("/me/promotions", tags=["premium"])
async def mine(user: UserDep, session: SessionDep) -> PromotionsOut:
    return await service.overview(session, user)


@router.post("/me/promotions", tags=["premium"])
async def promote(body: Promote, user: UserDep, session: SessionDep) -> PromotionsOut:
    return await service.promote(session, user, body)


@router.get("/promotions", tags=["premium"])
async def promoted(viewer: OptionalUserDep, session: SessionDep) -> PromotedOut:
    return await service.promoted(session, viewer)


@router.get("/admin/premium", tags=["administration"])
async def club(
    actor: UserDep,
    session: SessionDep,
    view: PremiumView = PremiumView.CLUB,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PremiumClub:
    return await service.club(session, actor, view, limit, offset)


@router.get("/admin/premium/users/{user_id}", tags=["administration"])
async def chronicle(user_id: uuid.UUID, actor: UserDep, session: SessionDep) -> PremiumChronicle:
    return await service.chronicle(session, actor, user_id)
