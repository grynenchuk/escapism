"""What the home page puts forward, and the editors' control of it."""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.dependencies import SessionDep, UserDep
from app.api.schemas import Page
from app.modules.showcase import schemas, service
from app.modules.showcase.models import PickKind

router = APIRouter()

NO_CONTENT = status.HTTP_204_NO_CONTENT


@router.get("/showcase", tags=["showcase"])
async def showcase(session: SessionDep) -> schemas.ShowcaseOut:
    """Public: the work of the day, the work of the week, a few recognised works and the
    best of all time."""
    return await service.shown(session)


@router.get("/showcase/winners", tags=["showcase"])
async def showcase_winners(kind: PickKind, session: SessionDep) -> list[schemas.WinnerOut]:
    """Public: the works of the day or of the week so far."""
    return await service.winners(session, kind)


@router.get("/admin/showcase", tags=["administration"])
async def showcase_overview(actor: UserDep, session: SessionDep) -> schemas.ShowcaseAdmin:
    return await service.overview(session, actor)


@router.get("/admin/showcase/candidates", tags=["administration"])
async def showcase_candidates(
    kind: PickKind, starts: date, actor: UserDep, session: SessionDep
) -> list[schemas.Candidate]:
    return await service.candidates(session, actor, kind, starts)


@router.get("/admin/showcase/history", tags=["administration"])
async def showcase_history(
    kind: PickKind,
    actor: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 15,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[schemas.PickOut]:
    return await service.history(session, actor, kind, limit, offset)


@router.put("/admin/showcase/picks/{kind}/{starts}", status_code=NO_CONTENT, tags=["administration"])
async def set_showcase_pick(
    kind: PickKind, starts: date, body: schemas.SetPick, actor: UserDep, session: SessionDep
) -> None:
    await service.set_pick(session, actor, kind, starts, body)


@router.delete("/admin/showcase/picks/{kind}/{starts}", status_code=NO_CONTENT, tags=["administration"])
async def reset_showcase_pick(kind: PickKind, starts: date, actor: UserDep, session: SessionDep) -> None:
    await service.reset_pick(session, actor, kind, starts)


@router.get("/admin/showcase/marks/{work_id}", tags=["administration"])
async def showcase_mark(work_id: uuid.UUID, actor: UserDep, session: SessionDep) -> schemas.WorkMarkOut:
    return await service.mark_of(session, actor, work_id)


@router.put("/admin/showcase/marks/{work_id}", status_code=NO_CONTENT, tags=["administration"])
async def set_showcase_mark(
    work_id: uuid.UUID, body: schemas.SetMark, actor: UserDep, session: SessionDep
) -> None:
    await service.set_mark(session, actor, work_id, body)


@router.delete("/admin/showcase/marks/{work_id}", status_code=NO_CONTENT, tags=["administration"])
async def clear_showcase_mark(work_id: uuid.UUID, actor: UserDep, session: SessionDep) -> None:
    await service.clear_mark(session, actor, work_id)
