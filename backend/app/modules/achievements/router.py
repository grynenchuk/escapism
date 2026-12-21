"""Honours of an author's page, and the administration of achievements."""

import uuid

from fastapi import APIRouter, Response, status

from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.modules.achievements import service
from app.modules.achievements.schemas import (
    AchievementAdminOut,
    AchievementIn,
    AchievementUpdate,
    HonoursOut,
    HonoursSettings,
    MetricOut,
)
from app.modules.titles.schemas import Reason

router = APIRouter(tags=["honours"])
NO_CONTENT = status.HTTP_204_NO_CONTENT


@router.get("/authors/{slug}/honours")
async def author_honours(slug: str, session: SessionDep, viewer: OptionalUserDep) -> HonoursOut:
    return await service.page(session, viewer, slug)


@router.get("/me/honours")
async def own_honours(user: UserDep, session: SessionDep) -> HonoursOut:
    return await service.own(session, user)


@router.patch("/me/honours", status_code=NO_CONTENT)
async def change_honours_settings(body: HonoursSettings, user: UserDep, session: SessionDep) -> Response:
    await service.change_settings(session, user, body)
    return Response(status_code=NO_CONTENT)


@router.get("/admin/metrics")
async def metrics(user: UserDep) -> list[MetricOut]:
    return [MetricOut(code=code, label=label) for code, label in service.metrics_list(user).items()]


@router.get("/admin/achievements")
async def achievements(user: UserDep, session: SessionDep) -> list[AchievementAdminOut]:
    return await service.definitions(session, user)


@router.post("/admin/achievements", status_code=status.HTTP_201_CREATED)
async def create_achievement(body: AchievementIn, user: UserDep, session: SessionDep) -> AchievementAdminOut:
    return await service.create(session, user, body)


@router.patch("/admin/achievements/{achievement_id}")
async def update_achievement(
    achievement_id: uuid.UUID, body: AchievementUpdate, user: UserDep, session: SessionDep
) -> AchievementAdminOut:
    return await service.update(session, user, achievement_id, body)


@router.delete("/admin/achievements/{achievement_id}", status_code=NO_CONTENT)
async def remove_achievement(achievement_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.remove(session, user, achievement_id)
    return Response(status_code=NO_CONTENT)


@router.post("/admin/authors/{slug}/achievements/{achievement_id}/revoke", status_code=NO_CONTENT)
async def revoke_achievement(
    slug: str, achievement_id: uuid.UUID, body: Reason, user: UserDep, session: SessionDep
) -> Response:
    await service.revoke(session, user, slug, achievement_id, body.reason)
    return Response(status_code=NO_CONTENT)


@router.post("/admin/authors/{slug}/recount", status_code=NO_CONTENT)
async def recount_author(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.recount_author(session, user, slug)
    return Response(status_code=NO_CONTENT)


@router.post("/admin/recount", status_code=status.HTTP_202_ACCEPTED)
async def recount_everyone(user: UserDep, session: SessionDep) -> dict[str, int]:
    return {"accounts": await service.recount_everyone(session, user)}
