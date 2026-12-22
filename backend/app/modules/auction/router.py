"""The weekly author auction."""

from fastapi import APIRouter

from app.api.dependencies import SessionDep, UserDep
from app.modules.auction import service
from app.modules.auction.schemas import AuctionOut, Bid, WinnerOut

router = APIRouter()


@router.get("/auction/winner", tags=["auction"])
async def winner(session: SessionDep) -> WinnerOut:
    """Public: the author featured this week."""
    return await service.winner(session)


@router.get("/me/auction", tags=["auction"])
async def state(user: UserDep, session: SessionDep) -> AuctionOut:
    return await service.state(session, user)


@router.post("/me/auction/bids", tags=["auction"])
async def bid(body: Bid, user: UserDep, session: SessionDep) -> AuctionOut:
    return await service.bid(session, user, body)
