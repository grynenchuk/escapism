import uuid
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict

from app.api.dependencies import SessionDep, UserDep
from app.api.schemas import Page
from app.modules.audit import service

router = APIRouter(tags=["administration"])


class AuditEntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_id: uuid.UUID | None
    actor_label: str
    action: str
    target_type: str
    target_id: str
    target_label: str
    details: dict[str, Any]
    created_at: datetime


@router.get("/admin/audit")
async def audit_log(
    actor: UserDep,
    session: SessionDep,
    action: Annotated[str | None, Query(max_length=60)] = None,
    target_id: Annotated[str | None, Query(max_length=60)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[AuditEntryOut]:
    found, total = await service.entries(session, actor, action, target_id, limit, offset)
    return Page(items=[AuditEntryOut.model_validate(entry) for entry in found], total=total)
