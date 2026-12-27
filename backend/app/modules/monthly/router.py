"""The events of the month, for the signed-in person."""

from fastapi import APIRouter

from app.api.dependencies import SessionDep, UserDep
from app.modules.monthly import service
from app.modules.monthly.schemas import MonthlyOut

router = APIRouter(tags=["economy"])


@router.get("/me/month")
async def my_month(user: UserDep, session: SessionDep) -> MonthlyOut:
    return await service.mine(session, user)
