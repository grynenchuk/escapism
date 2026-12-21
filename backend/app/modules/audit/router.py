import uuid
from datetime import date, datetime, time, timedelta
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.dependencies import SessionDep, UserDep
from app.api.schemas import Page
from app.modules.analytics.tracking import KYIV
from app.modules.audit import service
from app.modules.audit.schemas import AuditEntryOut

router = APIRouter(tags=["administration"])


@router.get("/admin/audit")
async def audit_log(
    actor: UserDep,
    session: SessionDep,
    action: Annotated[str | None, Query(max_length=60)] = None,
    target_id: Annotated[str | None, Query(max_length=60)] = None,
    target_type: Annotated[str | None, Query(max_length=30)] = None,
    actor_id: uuid.UUID | None = None,
    q: Annotated[str, Query(max_length=100)] = "",
    date_from: date | None = None,
    date_to: date | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[AuditEntryOut]:
    wanted = service.Search(
        q=q.strip(),
        action=action,
        target_type=target_type,
        target_id=target_id,
        actor_id=actor_id,
        since=datetime.combine(date_from, time.min, KYIV) if date_from else None,
        before=datetime.combine(date_to + timedelta(days=1), time.min, KYIV) if date_to else None,
    )
    found, total = await service.entries(session, actor, wanted, limit, offset)
    return Page(items=[AuditEntryOut.model_validate(entry) for entry in found], total=total)
