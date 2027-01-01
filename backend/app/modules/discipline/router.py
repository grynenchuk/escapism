import uuid

from fastapi import APIRouter

from app.api.dependencies import SessionDep, UserDep
from app.modules.discipline import service
from app.modules.discipline.schemas import StandingOut, ViolationIn

router = APIRouter(tags=["administration"])


@router.get("/admin/users/{user_id}/violations")
async def violations(user_id: uuid.UUID, actor: UserDep, session: SessionDep) -> StandingOut:
    return await service.standing(session, actor, user_id)


@router.post("/admin/users/{user_id}/violations")
async def add_violation(
    user_id: uuid.UUID, body: ViolationIn, actor: UserDep, session: SessionDep
) -> StandingOut:
    return await service.add(session, actor, user_id, body)


@router.delete("/admin/users/{user_id}/violations/{violation_id}")
async def revoke_violation(
    user_id: uuid.UUID, violation_id: uuid.UUID, actor: UserDep, session: SessionDep
) -> StandingOut:
    return await service.revoke(session, actor, user_id, violation_id)
