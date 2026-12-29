"""Supporting the site, complaining and suggesting; and the queues in the administration."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request, status

from app.api import rate_limit
from app.api.dependencies import RedisDep, SessionDep, UserDep
from app.api.schemas import Page
from app.modules.feedback import complaints, schemas, socials, suggestions, support
from app.modules.feedback.models import ComplaintTarget, SuggestionCategory

router = APIRouter(tags=["feedback"])

NO_CONTENT = status.HTTP_204_NO_CONTENT
CREATED = status.HTTP_201_CREATED
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get("/support")
async def support_page(session: SessionDep) -> schemas.SupportOut:
    return await support.public(session)


@router.get("/socials")
async def social_links(session: SessionDep) -> schemas.SocialLinksOut:
    return await socials.public(session)


@router.post("/complaints", status_code=CREATED)
async def complain(
    body: schemas.ComplaintIn, request: Request, user: UserDep, session: SessionDep, redis: RedisDep
) -> schemas.ComplaintOut:
    await rate_limit.check(redis, "complaint", rate_limit.client_address(request), str(user.id))
    return await complaints.send(session, user, body)


@router.get("/me/complaints")
async def my_complaints(
    user: UserDep, session: SessionDep, limit: Limit = 20, offset: Offset = 0
) -> Page[schemas.ComplaintOut]:
    items, total = await complaints.mine(session, user, limit, offset)
    return Page(items=items, total=total)


@router.post("/suggestions", status_code=CREATED)
async def suggest(
    body: schemas.SuggestionIn, request: Request, user: UserDep, session: SessionDep, redis: RedisDep
) -> schemas.SuggestionOut:
    await rate_limit.check(redis, "suggestion", rate_limit.client_address(request), str(user.id))
    return await suggestions.send(session, user, body)


@router.get("/me/suggestions")
async def my_suggestions(
    user: UserDep, session: SessionDep, limit: Limit = 20, offset: Offset = 0
) -> Page[schemas.SuggestionOut]:
    items, total = await suggestions.mine(session, user, limit, offset)
    return Page(items=items, total=total)


@router.get("/admin/complaints")
async def complaint_queue(
    actor: UserDep,
    session: SessionDep,
    state: schemas.ComplaintFilter = "open",
    target_type: ComplaintTarget | None = None,
    limit: Limit = 25,
    offset: Offset = 0,
) -> Page[schemas.AdminComplaint]:
    items, total = await complaints.queue(
        session, actor, status=state, target_type=target_type, limit=limit, offset=offset
    )
    return Page(items=items, total=total)


@router.put("/admin/complaints/{complaint_id}", status_code=NO_CONTENT)
async def decide_complaint(
    complaint_id: uuid.UUID, body: schemas.ComplaintDecision, actor: UserDep, session: SessionDep
) -> None:
    await complaints.decide(session, actor, complaint_id, body)


@router.get("/admin/suggestions")
async def suggestion_queue(
    actor: UserDep,
    session: SessionDep,
    state: schemas.SuggestionFilter = "open",
    category: SuggestionCategory | None = None,
    limit: Limit = 25,
    offset: Offset = 0,
) -> Page[schemas.AdminSuggestion]:
    items, total = await suggestions.queue(
        session, actor, status=state, category=category, limit=limit, offset=offset
    )
    return Page(items=items, total=total)


@router.put("/admin/suggestions/{suggestion_id}", status_code=NO_CONTENT)
async def answer_suggestion(
    suggestion_id: uuid.UUID, body: schemas.SuggestionAnswer, actor: UserDep, session: SessionDep
) -> None:
    await suggestions.answer(session, actor, suggestion_id, body)


@router.get("/admin/support")
async def editable_support_page(actor: UserDep, session: SessionDep) -> schemas.SupportOut:
    return await support.editable(session, actor)


@router.put("/admin/support")
async def save_support_page(
    body: schemas.SupportIn, actor: UserDep, session: SessionDep
) -> schemas.SupportOut:
    return await support.save(session, actor, body)


@router.put("/admin/socials")
async def save_social_links(
    body: schemas.SocialLinksIn, actor: UserDep, session: SessionDep
) -> schemas.SocialLinksOut:
    return await socials.save(session, actor, body)
