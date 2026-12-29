import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, Request, Response, status

from app.api import cookies
from app.api.body import IMAGE_BODY, read_body
from app.api.dependencies import SessionDep, SettingsDep, UserDep
from app.api.schemas import Page
from app.core.images import MAX_IMAGE
from app.modules.publications import covers
from app.modules.users import service
from app.modules.users.models import Role, UserStatus
from app.modules.users.schemas import (
    DeleteAccount,
    Me,
    OnlineOut,
    ProfileChange,
    RolesChange,
    Suspension,
    TourEnd,
    UserListItem,
    UserSort,
    UserSummary,
)

router = APIRouter()


@router.get("/me", tags=["account"])
async def me(user: UserDep) -> Me:
    return Me.of(user)


@router.patch("/me", tags=["account"])
async def change_profile(body: ProfileChange, user: UserDep, session: SessionDep) -> Me:
    """Opening the profile (`is_public`) also makes its owner an author."""
    changed = await service.update_profile(
        session,
        user,
        body.alias,
        body.slug,
        body.is_public,
        body.bio,
        body.editorial_ok,
        body.hide_online,
        body.social_url,
    )
    return Me.of(changed)


@router.get("/online", tags=["account"])
async def online(session: SessionDep) -> OnlineOut:
    """How many registered people have been on the site in the last minutes: a number, no names."""
    return OnlineOut(count=await service.online(session))


@router.put("/me/photo", tags=["account"], openapi_extra=IMAGE_BODY)
async def set_photo(request: Request, user: UserDep, session: SessionDep) -> Me:
    """The body is the picture itself: JPEG, PNG or WEBP up to 900 KB. It replaces the old one."""
    data = await read_body(request, MAX_IMAGE)
    declared = request.headers.get("content-type", "")
    return Me.of(await service.set_photo(session, user, declared, data))


@router.delete("/me/photo", tags=["account"])
async def remove_photo(user: UserDep, session: SessionDep) -> Me:
    return Me.of(await service.remove_photo(session, user))


@router.post("/me/tour", tags=["account"])
async def end_tour(body: TourEnd, user: UserDep, session: SessionDep) -> Me:
    """The walk through the site is not offered again. Its end brings Sparks, once."""
    return Me.of(await service.end_tour(session, user, body.finished))


@router.post("/me/deactivate", status_code=status.HTTP_204_NO_CONTENT, tags=["account"])
async def deactivate(response: Response, user: UserDep, session: SessionDep) -> None:
    """Hides the account. Signing in again brings it back."""
    await service.deactivate(session, user)
    cookies.clear_session(response)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT, tags=["account"])
async def delete_account(
    body: DeleteAccount, response: Response, user: UserDep, session: SessionDep, settings: SettingsDep
) -> None:
    """Deletes the account and everything it owns. The person confirms by typing their address."""
    files = await covers.of_author(session, user.id)
    await service.delete(session, user, body.email)
    covers.discard(settings.media_dir, files)
    cookies.clear_session(response)


@router.get("/admin/users", tags=["administration"])
async def users(
    actor: UserDep,
    session: SessionDep,
    q: Annotated[str, Query(max_length=100)] = "",
    role: Role | None = None,
    status: UserStatus | None = None,
    sort: UserSort = "newest",
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
    created_from: date | None = None,
    created_to: date | None = None,
    active_days: Annotated[int | None, Query(ge=1, le=365)] = None,
    has_works: bool | None = None,
) -> Page[UserListItem]:
    found, total = await service.find(
        session,
        actor,
        q.strip(),
        role,
        status,
        sort,
        limit,
        offset,
        created_from=created_from,
        created_to=created_to,
        active_days=active_days,
        has_works=has_works,
    )
    works = await service.published_counts(session, found)
    items = [UserListItem.listed(user, works.get(user.id, 0)) for user in found]
    return Page(items=items, total=total)


@router.put("/admin/users/{user_id}/publishing-restriction", tags=["administration"])
async def restrict_publishing(
    user_id: uuid.UUID, body: Suspension, actor: UserDep, session: SessionDep
) -> UserSummary:
    return UserSummary.of(await service.restrict_publishing(session, actor, user_id, body.reason))


@router.delete("/admin/users/{user_id}/publishing-restriction", tags=["administration"])
async def allow_publishing(user_id: uuid.UUID, actor: UserDep, session: SessionDep) -> UserSummary:
    return UserSummary.of(await service.restrict_publishing(session, actor, user_id, None))


@router.get("/admin/users/{user_id}", tags=["administration"])
async def user(user_id: uuid.UUID, actor: UserDep, session: SessionDep) -> UserSummary:
    return UserSummary.of(await service.get_for(session, actor, user_id))


@router.put("/admin/users/{user_id}/roles", tags=["administration"])
async def set_roles(
    user_id: uuid.UUID, body: RolesChange, actor: UserDep, session: SessionDep
) -> UserSummary:
    """Everyone keeps the reader role. Administrator roles need `role.assign_admin`."""
    return UserSummary.of(await service.set_roles(session, actor, user_id, body.roles))


@router.put("/admin/users/{user_id}/suspension", tags=["administration"])
async def suspend(user_id: uuid.UUID, body: Suspension, actor: UserDep, session: SessionDep) -> UserSummary:
    """Takes effect on the person's next request."""
    return UserSummary.of(await service.suspend(session, actor, user_id, body.reason))


@router.delete("/admin/users/{user_id}/suspension", tags=["administration"])
async def restore(user_id: uuid.UUID, actor: UserDep, session: SessionDep) -> UserSummary:
    return UserSummary.of(await service.restore(session, actor, user_id))
