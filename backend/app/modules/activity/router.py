from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.dependencies import SessionDep, UserDep
from app.modules.activity import service
from app.modules.activity.schemas import ActivityOut

router = APIRouter(tags=["social"])


@router.get("/me/activity")
async def my_activity(
    user: UserDep,
    session: SessionDep,
    before: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
) -> list[ActivityOut]:
    return await service.recent(session, user, before=before, limit=limit)
