"""Buying Premium and promotion, and what is promoted now."""

from fastapi import APIRouter

from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.modules.premium import service
from app.modules.premium.schemas import (
    BuyPremium,
    PremiumOut,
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
