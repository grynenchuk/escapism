"""The people and communities who run an event. Every change locks the event's row."""

import uuid
from collections.abc import Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.modules.audit import service as audit
from app.modules.communities import service as communities
from app.modules.events import service as events
from app.modules.events.models import (
    CohostStatus,
    Event,
    EventCommunityLink,
    EventTeamMember,
    TeamRole,
    TeamStatus,
)
from app.modules.events.permissions import OWNER_RANK, RANK, SCOPED_ROLES, EventPermission
from app.modules.events.repository import EventRepository
from app.modules.events.schemas import EventOut, TeamChange, TeamInvitation, TeamLogOut, TeamMemberOut
from app.modules.publications import service as publications
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify, retract, settle_request
from app.modules.users import service as users
from app.modules.users.models import User

MISSING = "Людину в команді не знайдено."
PUBLIC_ROLES = frozenset(
    {TeamRole.ORGANIZER, TeamRole.CO_ORGANIZER, TeamRole.COORDINATOR, TeamRole.MODERATOR}
)


async def _roles(session: AsyncSession, event: Event, user_id: object) -> list[EventTeamMember]:
    return [row for row in await EventRepository(session).team(event.id) if row.user_id == user_id]


async def _seen(
    session: AsyncSession, user: User, slug: str, *, lock: bool = True
) -> tuple[Event, list[EventTeamMember], frozenset[EventPermission]]:
    event = await events.visible(session, user, slug, lock=lock)
    roles = await _roles(session, event, user.id)
    return event, roles, events.access(event, user, roles)


def _rank(roles: list[EventTeamMember], permissions: frozenset[EventPermission]) -> int:
    # Only the owner and administrators can transfer an event.
    if EventPermission.TRANSFER in permissions:
        return OWNER_RANK
    return max((RANK[TeamRole(r.role)] for r in roles if r.status == TeamStatus.ACCEPTED), default=0)


def _require_over(role: TeamRole, rank: int, permissions: frozenset[EventPermission]) -> None:
    """Team managers act on roles below their own. Whoever runs the jury also appoints its members."""
    manages = EventPermission.TEAM_MANAGE in permissions and RANK[role] < rank
    if not manages and not (role == TeamRole.JURY and EventPermission.JURY in permissions):
        raise Forbidden("Цю роль може призначати лише той, хто стоїть вище.", "rank")


def _check_grants(
    role: TeamRole, scopes: Sequence[str], added: Sequence[str], permissions: frozenset[EventPermission]
) -> None:
    if scopes and role not in SCOPED_ROLES:
        message = "Обмежити частинами можна лише співорганізатора чи координатора."
        raise Invalid(message, "bad_scope", {"scopes": message})
    if role == TeamRole.COORDINATOR and not scopes:
        message = "Вкажи, за що відповідає координатор."
        raise Invalid(message, "scope_required", {"scopes": message})
    if not {EventPermission(name) for name in added} <= permissions:
        raise Forbidden("Передати можна лише те, що маєш сам.", "cannot_delegate")


def _log(session: AsyncSession, user: User, event: Event, action: str, **details: object) -> None:
    audit.record(session, user, action, "event", event.id, event.title, **details)


async def _row(session: AsyncSession, event: Event, user_slug: str, role: TeamRole) -> EventTeamMember:
    for row in await EventRepository(session).team(event.id):
        if row.role == role and row.profile.slug == user_slug:
            return row
    raise NotFound(MISSING)


async def _line(session: AsyncSession, event: Event, user_slug: str, role: TeamRole) -> TeamMemberOut:
    return TeamMemberOut.of(await _row(session, event, user_slug, role), detailed=True)


def _cohost_group(event_id: uuid.UUID, community_id: uuid.UUID) -> str:
    return f"request:cohost:{event_id}:{str(community_id)[:8]}"


async def members(session: AsyncSession, viewer: User | None, slug: str) -> list[TeamMemberOut]:
    """The team sees every line. Others see who has accepted a role in running the event."""
    event = await events.visible(session, viewer, slug)
    rows = await EventRepository(session).team(event.id)
    mine = [row for row in rows if viewer is not None and row.user_id == viewer.id]
    inside = bool(events.access(event, viewer, mine)) or any(r.status == TeamStatus.ACCEPTED for r in mine)
    if not inside:
        rows = [
            row
            for row in rows
            if row in mine
            or (row.status == TeamStatus.ACCEPTED and row.role in PUBLIC_ROLES and row.profile.is_public)
        ]
    return [TeamMemberOut.of(row, detailed=inside or row in mine) for row in rows]


async def invite(session: AsyncSession, user: User, slug: str, body: TeamInvitation) -> TeamMemberOut:
    event, roles, permissions = await _seen(session, user, slug)
    _require_over(body.role, _rank(roles, permissions), permissions)
    extra = sorted({str(name) for name in body.extra_permissions})
    _check_grants(body.role, body.scopes, extra, permissions)
    profile = await publications.author(session, body.user_slug)
    if profile.user_id == event.organizer_id:
        raise Conflict("Власник події вже керує нею.", "is_owner")
    theirs = await _roles(session, event, profile.user_id)
    row = next((r for r in theirs if r.role == body.role), None)
    if row is not None and row.status != TeamStatus.DECLINED:
        raise Conflict("Ця людина вже має таку роль або запрошення.", "duplicate")
    new = row is None
    if row is None:
        row = EventTeamMember(event_id=event.id, user_id=profile.user_id, role=body.role)
    row.status = TeamStatus.INVITED
    row.scopes, row.extra_permissions = sorted({str(s) for s in body.scopes}), extra
    row.invited_by = user.id
    if new:
        await EventRepository(session).add(row)
    _log(session, user, event, "event.team_invite", who=body.user_slug, role=body.role)
    await notify(
        session,
        [profile.user_id],
        user.id,
        NotificationKind.TEAM_INVITE,
        group=f"team_invite:{event.id}",
        event_id=event.id,
    )
    await session.commit()
    return await _line(session, event, body.user_slug, body.role)


async def change(
    session: AsyncSession, user: User, slug: str, user_slug: str, role: TeamRole, body: TeamChange
) -> TeamMemberOut:
    event, roles, permissions = await _seen(session, user, slug)
    _require_over(role, _rank(roles, permissions), permissions)
    row = await _row(session, event, user_slug, role)
    if row.user_id == user.id:
        raise Forbidden("Свої права самому не змінюють.", "own_role")
    scopes: list[str] = row.scopes if body.scopes is None else sorted({str(s) for s in body.scopes})
    extra = row.extra_permissions
    if body.extra_permissions is not None:
        extra = sorted({str(name) for name in body.extra_permissions})
    # Only what is being added has to be the actor's own.
    _check_grants(role, scopes, [name for name in extra if name not in row.extra_permissions], permissions)
    row.scopes, row.extra_permissions = scopes, extra
    _log(session, user, event, "event.team_change", who=user_slug, role=role, scopes=scopes, extra=extra)
    await session.commit()
    return await _line(session, event, user_slug, role)


async def remove(session: AsyncSession, user: User, slug: str, user_slug: str, role: TeamRole) -> None:
    """Takes a role away, or leaves one's own."""
    event, roles, permissions = await _seen(session, user, slug)
    if user.profile.slug != user_slug:
        _require_over(role, _rank(roles, permissions), permissions)
    row = await _row(session, event, user_slug, role)
    others = await _roles(session, event, row.user_id)
    if not any(r.role != role and r.status == TeamStatus.INVITED for r in others):
        await retract(session, row.user_id, f"team_invite:{event.id}")
    if user.id != row.user_id and row.status == TeamStatus.ACCEPTED:
        subject = f"подія «{event.title}»: тебе прибрано з команди"
        await events.tell_one(session, event, row.user_id, NotificationKind.MEMBER_REMOVED, user.id, subject)
    await EventRepository(session).remove(row)
    _log(session, user, event, "event.team_remove", who=user_slug, role=role)
    await session.commit()


async def answer(session: AsyncSession, user: User, slug: str, role: TeamRole, accept: bool) -> TeamMemberOut:
    event, roles, _ = await _seen(session, user, slug)
    row = next((r for r in roles if r.role == role), None)
    if row is None:
        raise NotFound("Запрошення не знайдено.")
    if row.status != TeamStatus.INVITED:
        raise Conflict("На це запрошення вже відповіли.", "answered")
    row.status = TeamStatus.ACCEPTED if accept else TeamStatus.DECLINED
    _log(session, user, event, "event.team_answer", role=role, accepted=accept)
    if row.invited_by is not None:
        kind = NotificationKind.INVITE_ACCEPTED if accept else NotificationKind.INVITE_DECLINED
        subject = f"команда події «{event.title}»"
        await events.tell_one(session, event, row.invited_by, kind, user.id, subject)
    await session.commit()
    return TeamMemberOut.of(row, detailed=True)


async def log(
    session: AsyncSession, user: User, slug: str, limit: int, offset: int
) -> tuple[list[TeamLogOut], int]:
    event, _, permissions = await _seen(session, user, slug, lock=False)
    if EventPermission.SETTINGS not in permissions:
        raise Forbidden()
    rows, total = await audit.history(session, "event", event.id, limit, offset)
    entries = [
        TeamLogOut(
            action=row.action,
            # The label carries the email address after the name.
            actor=row.actor_label.rsplit(" <", 1)[0],
            details=row.details,
            created_at=row.created_at,
        )
        for row in rows
    ]
    return entries, total


async def transfer(session: AsyncSession, user: User, slug: str, user_slug: str) -> EventOut:
    """Makes someone who is already in the team the owner. The former owner stays as an organizer."""
    event, _, permissions = await _seen(session, user, slug)
    if EventPermission.TRANSFER not in permissions:
        raise Forbidden()
    profile = await publications.author(session, user_slug)
    repository = EventRepository(session)
    theirs = await _roles(session, event, profile.user_id)
    if not any(row.status == TeamStatus.ACCEPTED for row in theirs):
        raise Conflict("Передати подію можна лише тому, хто вже в команді.", "not_in_team")
    if event.community_id is not None:
        heir = await users.get(session, profile.user_id)
        if heir is None or not await communities.is_host_of(session, heir.id, event.community_id):
            raise Conflict("Новий власник має бути власником чи адміністратором спільноти.", "not_host")
    former = event.organizer_id
    for row in theirs:
        await repository.remove(row)
    kept = await _roles(session, event, former)
    organizer = next((row for row in kept if row.role == TeamRole.ORGANIZER), None)
    if organizer is None:
        await repository.add(
            EventTeamMember(
                event_id=event.id, user_id=former, role=TeamRole.ORGANIZER, status=TeamStatus.ACCEPTED
            )
        )
    else:
        organizer.status = TeamStatus.ACCEPTED
    event.organizer_id = profile.user_id
    subject = f"тепер подія «{event.title}» твоя"
    await events.tell_one(session, event, profile.user_id, NotificationKind.ROLE_CHANGED, user.id, subject)
    _log(session, user, event, "event.transfer", who=user_slug)
    await session.commit()
    return await events.view(session, slug, user)


# Communities that run the event together


async def add_community(session: AsyncSession, user: User, slug: str, community: str) -> EventOut:
    """The event's owner invites a community, and its host accepts. Someone who is both does both at once."""
    event, _, permissions = await _seen(session, user, slug)
    owns = EventPermission.SETTINGS in permissions
    community_id, name, hosts = await communities.seen_by(session, user, community)
    if community_id == event.community_id:
        raise Conflict("Це вже головна спільнота події.", "duplicate")
    link = next((row for row in event.cohosts if row.community_id == community_id), None)
    if link is None:
        if not owns:
            raise Forbidden()
        status = CohostStatus.ACCEPTED if hosts else CohostStatus.INVITED
        await EventRepository(session).add(
            EventCommunityLink(event_id=event.id, community_id=community_id, status=status)
        )
        if status == CohostStatus.INVITED:
            await notify(
                session,
                await communities.host_ids(session, community_id),
                user.id,
                NotificationKind.REQUEST_NEW,
                group=_cohost_group(event.id, community_id),
                subject=f"спільноту «{name}» запрошують провести подію «{event.title}»",
                link=f"/communities/{community}",
            )
    elif not owns and not hosts:
        raise Forbidden()
    elif link.status == CohostStatus.INVITED and hosts:
        link.status = CohostStatus.ACCEPTED
        await settle_request(session, _cohost_group(event.id, community_id))
        kind = NotificationKind.REQUEST_APPROVED
        subject = f"спільнота «{name}» проводить подію «{event.title}» разом із тобою"
        await events.tell_one(session, event, event.organizer_id, kind, user.id, subject)
    _log(session, user, event, "event.community_add", community=name)
    await session.commit()
    return await events.view(session, slug, user)


async def remove_community(session: AsyncSession, user: User, slug: str, community: str) -> None:
    """By the event's owner, or by a host of the community."""
    event, _, permissions = await _seen(session, user, slug)
    community_id, name, hosts = await communities.seen_by(session, user, community)
    link = next((row for row in event.cohosts if row.community_id == community_id), None)
    if link is None:
        raise NotFound("Спільнота не бере участі в цій події.")
    if EventPermission.SETTINGS not in permissions and not hosts:
        raise Forbidden()
    if link.status == CohostStatus.INVITED:
        await settle_request(session, _cohost_group(event.id, community_id))
        if EventPermission.SETTINGS not in permissions:
            kind = NotificationKind.REQUEST_REJECTED
            subject = f"спільнота «{name}» не бере участі в події «{event.title}»"
            await events.tell_one(session, event, event.organizer_id, kind, user.id, subject)
    await EventRepository(session).remove(link)
    _log(session, user, event, "event.community_remove", community=name)
    # Members of that community may have lost their place.
    await events.settle(session, slug)
    await session.commit()


async def invitations_for(
    session: AsyncSession, user: User, community: str, limit: int, offset: int
) -> list[EventOut]:
    """Events that ask this community to run them too. For its hosts."""
    community_id, _, hosts = await communities.seen_by(session, user, community)
    if not hosts:
        raise Forbidden()
    rows = await EventRepository(session).invited_to_cohost(community_id, limit, offset)
    return await events.views(session, rows, user)
