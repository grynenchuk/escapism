"""Events, taking part, favourites and pictures."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request, Response, status

from app.api.body import IMAGE_BODY, read_body
from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.api.schemas import Page
from app.core.images import MAX_IMAGE
from app.modules.events import highlights, service, team
from app.modules.events.models import EventType, ImageKind, TeamRole
from app.modules.events.repository import Filters
from app.modules.events.schemas import (
    EventCreate,
    EventImageOut,
    EventInvitation,
    EventOut,
    EventUpdate,
    HighlightCreate,
    HighlightOut,
    ParticipantOut,
    ParticipantUpdate,
    Phase,
    Removal,
    TeamAnswer,
    TeamChange,
    TeamInvitation,
    TeamLogOut,
    TeamMemberOut,
    Transfer,
)
from app.modules.media.service import KEEP as KEEP_MEDIA

router = APIRouter(tags=["events"])

Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


def _no_content() -> Response:
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/events")
async def events(
    session: SessionDep,
    viewer: OptionalUserDep,
    q: Annotated[str, Query(max_length=100)] = "",
    type: EventType | None = None,
    category: Annotated[str, Query(max_length=60)] = "",
    phase: Phase | None = None,
    community: Annotated[str, Query(max_length=100)] = "",
    mine: bool | Literal["favourite"] = False,
    limit: Limit = 24,
    offset: Offset = 0,
) -> Page[EventOut]:
    items, total = await service.listing(
        session,
        viewer,
        filters=Filters(q=q, type=type, category=category, phase=phase),
        community=community,
        mine=mine is True,
        favourite=mine == "favourite",
        limit=limit,
        offset=offset,
    )
    return Page(items=items, total=total)


@router.post("/events", status_code=status.HTTP_201_CREATED)
async def create_event(body: EventCreate, user: UserDep, session: SessionDep) -> EventOut:
    return await service.create(session, user, body)


@router.get("/events/{slug}")
async def event(slug: str, session: SessionDep, viewer: OptionalUserDep) -> EventOut:
    return await service.get(session, viewer, slug)


@router.patch("/events/{slug}")
async def update_event(slug: str, body: EventUpdate, user: UserDep, session: SessionDep) -> EventOut:
    return await service.update(session, user, slug, body)


@router.delete("/events/{slug}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_event(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.delete(session, user, slug)
    return _no_content()


@router.post("/events/{slug}/publish")
async def publish_event(slug: str, user: UserDep, session: SessionDep) -> EventOut:
    return await service.publish(session, user, slug)


@router.post("/events/{slug}/cancel")
async def cancel_event(slug: str, user: UserDep, session: SessionDep) -> EventOut:
    return await service.cancel(session, user, slug)


@router.post("/events/{slug}/archive")
async def archive_event(slug: str, user: UserDep, session: SessionDep) -> EventOut:
    return await service.archive(session, user, slug)


@router.put("/events/{slug}/participation")
async def take_part(slug: str, user: UserDep, session: SessionDep) -> EventOut:
    return await service.take_part(session, user, slug)


@router.delete("/events/{slug}/participation", status_code=status.HTTP_204_NO_CONTENT)
async def withdraw(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.withdraw(session, user, slug)
    return _no_content()


@router.get("/events/{slug}/participants")
async def event_participants(
    slug: str, session: SessionDep, viewer: OptionalUserDep, limit: Limit = 50, offset: Offset = 0
) -> Page[ParticipantOut]:
    items, total = await service.participants(session, viewer, slug, limit, offset)
    return Page(items=items, total=total)


@router.post("/events/{slug}/invitations")
async def invite_participant(
    slug: str, body: EventInvitation, user: UserDep, session: SessionDep
) -> ParticipantOut:
    return await service.invite(session, user, slug, body.user_slug)


@router.patch("/events/{slug}/participants/{user_slug}")
async def approve_participant(
    slug: str, user_slug: str, body: ParticipantUpdate, user: UserDep, session: SessionDep
) -> ParticipantOut:
    return await service.approve(session, user, slug, user_slug)


@router.delete("/events/{slug}/participants/{user_slug}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_participant(
    slug: str, user_slug: str, user: UserDep, session: SessionDep, body: Removal | None = None
) -> Response:
    await service.remove_participant(session, user, slug, user_slug, body.reason if body else "")
    return _no_content()


@router.put("/events/{slug}/favourite", status_code=status.HTTP_204_NO_CONTENT)
async def add_favourite(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.add_favourite(session, user, slug)
    return _no_content()


@router.delete("/events/{slug}/favourite", status_code=status.HTTP_204_NO_CONTENT)
async def remove_favourite(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.remove_favourite(session, user, slug)
    return _no_content()


@router.post("/events/{slug}/images", status_code=status.HTTP_201_CREATED, openapi_extra=IMAGE_BODY)
async def add_image(
    slug: str, request: Request, user: UserDep, session: SessionDep, kind: ImageKind = ImageKind.GALLERY
) -> EventImageOut:
    """The body is the picture itself: JPEG, PNG or WEBP up to 900 KB."""
    data = await read_body(request, MAX_IMAGE)
    declared = request.headers.get("content-type", "")
    return await service.add_image(session, user, slug, kind, declared, data)


@router.get("/events/{slug}/images/{image_id}", response_class=Response)
async def event_image(
    slug: str, image_id: uuid.UUID, session: SessionDep, viewer: OptionalUserDep
) -> Response:
    data, content_type = await service.image(session, viewer, slug, image_id)
    # A picture never changes under its address, but who may see it can.
    return Response(data, media_type=content_type, headers={"Cache-Control": KEEP_MEDIA})


@router.delete("/events/{slug}/images/{image_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_image(slug: str, image_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.delete_image(session, user, slug, image_id)
    return _no_content()


@router.get("/events/{slug}/team")
async def event_team(slug: str, session: SessionDep, viewer: OptionalUserDep) -> list[TeamMemberOut]:
    return await team.members(session, viewer, slug)


@router.post("/events/{slug}/team", status_code=status.HTTP_201_CREATED)
async def invite_to_team(
    slug: str, body: TeamInvitation, user: UserDep, session: SessionDep
) -> TeamMemberOut:
    return await team.invite(session, user, slug, body)


@router.put("/events/{slug}/team/me")
async def answer_team_invitation(
    slug: str, body: TeamAnswer, user: UserDep, session: SessionDep
) -> TeamMemberOut:
    return await team.answer(session, user, slug, body.role, body.accept)


@router.get("/events/{slug}/team/log")
async def event_team_log(
    slug: str, user: UserDep, session: SessionDep, limit: Limit = 50, offset: Offset = 0
) -> Page[TeamLogOut]:
    items, total = await team.log(session, user, slug, limit, offset)
    return Page(items=items, total=total)


@router.patch("/events/{slug}/team/{user_slug}/{role}")
async def change_team_member(
    slug: str, user_slug: str, role: TeamRole, body: TeamChange, user: UserDep, session: SessionDep
) -> TeamMemberOut:
    return await team.change(session, user, slug, user_slug, role, body)


@router.delete("/events/{slug}/team/{user_slug}/{role}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_team_member(
    slug: str, user_slug: str, role: TeamRole, user: UserDep, session: SessionDep
) -> Response:
    await team.remove(session, user, slug, user_slug, role)
    return _no_content()


@router.post("/events/{slug}/transfer")
async def transfer_event(slug: str, body: Transfer, user: UserDep, session: SessionDep) -> EventOut:
    return await team.transfer(session, user, slug, body.user_slug)


@router.post("/events/{slug}/communities/{community}")
async def add_event_community(slug: str, community: str, user: UserDep, session: SessionDep) -> EventOut:
    """The owner invites a community; a host of that community calls this to accept."""
    return await team.add_community(session, user, slug, community)


@router.delete("/events/{slug}/communities/{community}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_event_community(slug: str, community: str, user: UserDep, session: SessionDep) -> Response:
    await team.remove_community(session, user, slug, community)
    return _no_content()


@router.get("/communities/{slug}/event-invitations")
async def community_event_invitations(
    slug: str, user: UserDep, session: SessionDep, limit: Limit = 24, offset: Offset = 0
) -> list[EventOut]:
    """Events that ask this community to run them too."""
    return await team.invitations_for(session, user, slug, limit, offset)


@router.get("/event-highlights")
async def event_highlights(session: SessionDep, viewer: OptionalUserDep) -> list[HighlightOut]:
    """The events of today, of this week, of this month and of other periods running now."""
    return await highlights.shown(session, viewer)


@router.delete("/event-highlights/{highlight_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_event_highlight(highlight_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await highlights.remove(session, user, highlight_id)
    return _no_content()


@router.get("/events/{slug}/highlights")
async def highlights_of_event(slug: str, user: UserDep, session: SessionDep) -> list[HighlightOut]:
    return await highlights.of_event(session, user, slug)


@router.post("/events/{slug}/highlights", status_code=status.HTTP_201_CREATED)
async def highlight_event(
    slug: str, body: HighlightCreate, user: UserDep, session: SessionDep
) -> HighlightOut:
    """Takes the place of the event this day, week or month had before."""
    return await highlights.add(session, user, slug, body)
