from fastapi import APIRouter

from app.api.dependencies import SessionDep, UserDep
from app.modules.reactions import service
from app.modules.reactions.schemas import ReactionForSale

router = APIRouter(tags=["social"])


@router.get("/reactions")
async def reactions_for_sale(user: UserDep, session: SessionDep) -> list[ReactionForSale]:
    return await service.shelf(session, user)


@router.post("/reactions/{kind}/buy")
async def buy_reaction(kind: str, user: UserDep, session: SessionDep) -> list[ReactionForSale]:
    return await service.buy(session, user, kind)
