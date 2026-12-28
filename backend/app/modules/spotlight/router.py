"""Who the readers noticed most last week."""

from fastapi import APIRouter

from app.api.dependencies import SessionDep
from app.modules.spotlight import service
from app.modules.spotlight.schemas import SpotlightOut

router = APIRouter(tags=["showcase"])


@router.get("/spotlight")
async def spotlight(session: SessionDep) -> SpotlightOut:
    return await service.current(session)
