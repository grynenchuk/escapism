"""Who may see and run an event, and who gets the places.

Every change to who takes part locks the event's row first, so places are never given out twice.
"""

import secrets
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import slugify
from app.modules.audit import service as audit
from app.modules.communities import service as communities
from app.modules.events.models import (
    CohostStatus,
    Event,
    EventFormat,
    EventImage,
    EventParticipant,
    EventPrivacy,
    EventStatus,
    EventTeamMember,
    EventType,
    Feature,
    ImageKind,
    ParticipantStatus,
    RegistrationMode,
    TeamStatus,
)
from app.modules.events.permissions import OWNER, EventPermission, permissions_of_team
from app.modules.events.repository import EventRepository, Filters, count_joined
from app.modules.events.schemas import (
    EventCreate,
    EventImageOut,
    EventOut,
    EventUpdate,
    ParticipantOut,
    Phase,
)
from app.modules.media import service as media_service
from app.modules.media.models import MediaPurpose
from app.modules.publications import service as publications
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify, retract, settle_request
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of

MAX_GALLERY = 10
CLEARABLE = frozenset(
    {
        "starts_at",
        "ends_at",
        "online_url",
        "community_id",
        "capacity",
        "registration_opens_at",
        "registration_closes_at",
        "price_minor",
    }
)


async def joined_count(session: AsyncSession, user_id: uuid.UUID) -> int:
    return await count_joined(session, user_id)


def request_group(event_id: uuid.UUID) -> str:
    return f"request:event:{event_id}"


async def tell_one(
    session: AsyncSession,
    event: Event,
    user_id: uuid.UUID,
    kind: NotificationKind,
    actor_id: uuid.UUID | None,
    subject: str,
    note: str = "",
) -> None:
    """Kept without `event_id`: someone refused may no longer see the event, and must still be told."""
    await notify(
        session,
        [user_id],
        actor_id,
        kind,
        group=f"{kind}:event:{event.id}",
        subject=subject,
        note=note,
        link=f"/events/{event.slug}",
    )


async def _approved(
    session: AsyncSession, event: Event, row: EventParticipant, actor_id: uuid.UUID | None
) -> None:
    await settle_request(session, request_group(event.id), row.user_id)
    queued = " (поки в черзі)" if row.status == ParticipantStatus.WAITLIST else ""
    subject = f"участь у події «{event.title}»{queued}"
    await tell_one(session, event, row.user_id, NotificationKind.REQUEST_APPROVED, actor_id, subject)


async def _reviewers(session: AsyncSession, event: Event) -> set[uuid.UUID]:
    """The owner and those of the team who look after the participants."""
    by_user: dict[uuid.UUID, list[EventTeamMember]] = {}
    for row in await EventRepository(session).team(event.id):
        by_user.setdefault(row.user_id, []).append(row)
    team = {
        user_id
        for user_id, rows in by_user.items()
        if EventPermission.PARTICIPANTS in permissions_of_team(rows)
    }
    return team | {event.organizer_id}


def phase_of(event: Event, now: datetime) -> Phase:
    if event.starts_at is None or now < event.starts_at:
        return "upcoming"
    if event.ends_at is None or now < event.ends_at:
        return "live"
    return "completed"


def _window_open(event: Event, now: datetime) -> bool:
    opened = event.registration_opens_at is None or event.registration_opens_at <= now
    closed = event.registration_closes_at is not None and event.registration_closes_at <= now
    return opened and not closed


def registration_open(event: Event, now: datetime) -> bool:
    running = event.status == EventStatus.PUBLISHED and phase_of(event, now) != "completed"
    return running and _window_open(event, now)


COMPETITIVE = frozenset({EventType.COMPETITION, EventType.TOURNAMENT, EventType.HACKATHON})


def _default_features(kind: str) -> list[str]:
    return sorted(str(f) for f in Feature) if kind in COMPETITIVE else [str(Feature.DISCUSSION)]


def access(event: Event, user: User | None, roles: Sequence[EventTeamMember]) -> frozenset[EventPermission]:
    """What this person may do with the event: as its owner, by their team roles, or as an administrator
    (who never gets into other people's drafts)."""
    if user is None:
        return frozenset()
    administers = Permission.EVENT_MANAGE_ANY in permissions_of(user)
    if user.id == event.organizer_id or (administers and event.status != EventStatus.DRAFT):
        return OWNER
    return permissions_of_team(roles)


async def _roles(session: AsyncSession, event: Event, user: User) -> list[EventTeamMember]:
    return (await EventRepository(session).team_of(user.id, [event.id])).get(event.id, [])


def _community_ids(event: Event) -> list[uuid.UUID]:
    """The main community and those that accepted an invitation to run the event too."""
    shared = [link.community_id for link in event.cohosts if link.status == CohostStatus.ACCEPTED]
    return ([event.community_id] if event.community_id else []) + shared


async def _members(session: AsyncSession, event: Event, user_ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
    found: set[uuid.UUID] = set()
    for community_id in _community_ids(event):
        found |= await communities.members_among(session, community_id, user_ids)
    return found


# Seeing


async def _may_see(session: AsyncSession, event: Event, viewer: User | None) -> bool:
    if viewer is not None:
        roles = await _roles(session, event, viewer)
        if access(event, viewer, roles) or any(r.status != TeamStatus.DECLINED for r in roles):
            return True
    if event.status == EventStatus.DRAFT:
        return False
    if viewer is not None:
        # Whoever is asked to run it too has to be able to read what they are asked into.
        for link in event.cohosts:
            invited = link.status == CohostStatus.INVITED
            if invited and await communities.is_host_of(session, viewer.id, link.community_id):
                return True
    organizer = await users.get(session, event.organizer_id)
    if organizer is None or not users.is_active(organizer):
        return False
    if event.privacy != EventPrivacy.COMMUNITY:
        return True
    return viewer is not None and bool(await _members(session, event, [viewer.id]))


async def _visible(session: AsyncSession, viewer: User | None, slug: str, *, lock: bool = False) -> Event:
    event = await EventRepository(session).by_slug(slug, lock=lock)
    if event is None or not await _may_see(session, event, viewer):
        raise NotFound("Подію не знайдено.")
    return event


async def _managed(
    session: AsyncSession, user: User, slug: str, needed: EventPermission, *, moderators: bool = False
) -> Event:
    """The event, locked, for someone about to change it: whoever has the permission in this event, or
    where allowed a moderator, who may act on any event that is not a draft.
    """
    event = await EventRepository(session).by_slug(slug, lock=True)
    if event is not None:
        if needed in access(event, user, await _roles(session, event, user)):
            return event
        moderator = Permission.COMMENT_MODERATE in permissions_of(user)
        if moderators and moderator and event.status != EventStatus.DRAFT:
            return event
        if await _may_see(session, event, user):
            raise Forbidden()
    raise NotFound("Подію не знайдено.")


async def _views(session: AsyncSession, events: Sequence[Event], viewer: User | None) -> list[EventOut]:
    repository = EventRepository(session)
    ids = [event.id for event in events]
    counts = await repository.counts(ids)
    mine = await repository.statuses(viewer.id, ids) if viewer else {}
    favourites = await repository.favourite_ids(viewer.id, ids) if viewer else set()
    team = await repository.team_of(viewer.id, ids) if viewer else {}
    attached = [event.community for event in events if event.community]
    attached += [link.community for event in events for link in event.cohosts]
    known = await communities.visible_among(session, viewer, attached)
    now = datetime.now(UTC)
    views = []
    for event in events:
        roles = team.get(event.id, [])
        permissions = access(event, viewer, roles)
        manages = EventPermission.EDIT in permissions
        status = mine.get(event.id)
        # A link to a meeting that is not open to all goes only to those who are in.
        public = event.privacy == EventPrivacy.PUBLIC and event.registration_mode == RegistrationMode.OPEN
        staff = any(role.status == TeamStatus.ACCEPTED for role in roles)
        community = event.community
        cohosts = []
        for link in event.cohosts:
            if link.status == CohostStatus.ACCEPTED:
                if manages or link.community_id in known:
                    cohosts.append(link)
            elif EventPermission.SETTINGS in permissions or (
                viewer is not None and await communities.is_host_of(session, viewer.id, link.community_id)
            ):
                cohosts.append(link)
        views.append(
            EventOut.of(
                event,
                phase=phase_of(event, now),
                registration_open=registration_open(event, now),
                going=counts.get((event.id, ParticipantStatus.GOING), 0),
                waiting=counts.get((event.id, ParticipantStatus.WAITLIST), 0),
                my_status=status,
                is_favourite=event.id in favourites,
                can_manage=manages,
                show_link=manages or staff or public or status == ParticipantStatus.GOING,
                community=community if community and (manages or community.id in known) else None,
                cohosts=cohosts,
                roles=roles,
                permissions=permissions,
            )
        )
    return views


async def _view(session: AsyncSession, slug: str, viewer: User | None) -> EventOut:
    """The event as it is now. The caller has already decided that the viewer may have it."""
    event = await EventRepository(session).by_slug(slug)
    if event is None:
        raise NotFound("Подію не знайдено.")
    return (await _views(session, [event], viewer))[0]


async def listing(
    session: AsyncSession,
    viewer: User | None,
    *,
    filters: Filters,
    community: str,
    mine: bool,
    favourite: bool,
    limit: int,
    offset: int,
) -> tuple[list[EventOut], int]:
    if (mine or favourite) and viewer is None:
        return [], 0
    if community:
        community_id = await communities.find_id(session, viewer, community)
        if community_id is None:
            return [], 0
        filters = Filters(filters.q, filters.type, filters.category, filters.phase, community_id)
    repository, now = EventRepository(session), datetime.now(UTC)
    if favourite and viewer:
        rows, total = await repository.favourites(viewer.id, filters, now, limit, offset)
    elif mine and viewer:
        rows, total = await repository.mine(viewer.id, filters, now, limit, offset)
    else:
        rows, total = await repository.catalogue(viewer.id if viewer else None, filters, now, limit, offset)
    return await _views(session, rows, viewer), total


async def get(session: AsyncSession, viewer: User | None, slug: str) -> EventOut:
    event = await _visible(session, viewer, slug)
    return (await _views(session, [event], viewer))[0]


# Writing


def _check(event: Event) -> None:
    """What must hold in every state."""
    if event.starts_at and event.ends_at and event.ends_at <= event.starts_at:
        message = "Подія має закінчуватися після початку."
        raise Invalid(message, "bad_dates", {"ends_at": message})
    opens, closes = event.registration_opens_at, event.registration_closes_at
    if opens and closes and closes <= opens:
        message = "Запис має закриватися пізніше, ніж відкривається."
        raise Invalid(message, "bad_dates", {"registration_closes_at": message})


def _community_required() -> Invalid:
    message = "Для події спільноти вибери спільноту."
    return Invalid(message, "community_required", {"community_id": message})


def _check_complete(event: Event) -> None:
    """What a published event cannot do without."""
    required = {
        "summary": (event.summary, "короткий опис"),
        "description": (event.description, "опис"),
        "starts_at": (event.starts_at, "час початку"),
        "ends_at": (event.ends_at, "час завершення"),
        "location": (event.location or event.format == EventFormat.ONLINE, "місце"),
        "online_url": (event.online_url or event.format == EventFormat.OFFLINE, "посилання"),
    }
    missing = {field: name for field, (value, name) in required.items() if not value}
    if missing:
        raise Invalid(
            f"Щоб опублікувати, заповни: {', '.join(missing.values())}.",
            "incomplete",
            {field: "Заповни це поле." for field in missing},
        )
    if event.privacy == EventPrivacy.COMMUNITY and event.community_id is None:
        raise _community_required()


TIME_AND_PLACE = ("starts_at", "ends_at", "timezone", "format", "location", "online_url")


async def create(session: AsyncSession, user: User, body: EventCreate) -> EventOut:
    communities.require_public_profile(user)
    if body.community_id is not None:
        await communities.host_of(session, user, body.community_id)
    elif body.privacy == EventPrivacy.COMMUNITY:
        raise _community_required()
    slug = f"{slugify(body.title, 'podiia', 80)}-{secrets.token_hex(3)}"
    values = body.model_dump()
    values["online_url"] = body.online_url or ""
    values["features"] = _default_features(body.type) if body.features is None else sorted(set(body.features))
    event = Event(slug=slug, organizer_id=user.id, **values)
    _check(event)
    await EventRepository(session).add(event)
    await session.commit()
    return await _view(session, slug, user)


async def update(session: AsyncSession, user: User, slug: str, body: EventUpdate) -> EventOut:
    event = await _managed(session, user, slug, EventPermission.EDIT)
    if event.status in (EventStatus.CANCELLED, EventStatus.ARCHIVED):
        raise Conflict("Скасовану чи архівну подію не можна змінити.", "closed")
    changes = {
        name: value
        for name, value in body.model_dump(exclude_unset=True).items()
        if value is not None or name in CLEARABLE
    }
    if "online_url" in changes:
        changes["online_url"] = changes["online_url"] or ""
    if "features" in changes:
        changes["features"] = sorted(set(changes["features"]))
    moved = "community_id" in changes and changes["community_id"] != event.community_id
    if moved:
        if event.status != EventStatus.DRAFT:
            raise Conflict("Опубліковану подію не можна перенести в іншу спільноту.", "published")
        if changes["community_id"] is not None:
            await communities.host_of(session, user, changes["community_id"])
    privacy = changes.get("privacy", event.privacy)
    touched = moved or privacy != event.privacy
    community_id = changes.get("community_id", event.community_id)
    switched = "features" in changes and changes["features"] != sorted(event.features)
    if (touched or switched) and EventPermission.SETTINGS not in access(
        event, user, await _roles(session, event, user)
    ):
        raise Forbidden("Це налаштування змінює тільки власник події.", "owner_only")
    if touched and privacy == EventPrivacy.COMMUNITY and community_id is None:
        raise _community_required()

    # What those who are coming must hear about.
    rescheduled = any(name in changes and changes[name] != getattr(event, name) for name in TIME_AND_PLACE)

    repository = EventRepository(session)
    if (capacity := changes.get("capacity")) is not None:
        going = (await repository.counts([event.id])).get((event.id, ParticipantStatus.GOING), 0)
        if capacity < going:
            message = f"Уже зареєстровано {going}: менше місць зробити не можна."
            raise Conflict(message, "capacity_taken", {"capacity": message})
    for name, value in changes.items():
        setattr(event, name, value)
    _check(event)
    if event.status == EventStatus.PUBLISHED:
        _check_complete(event)
    await session.flush()
    await _settle(session, event)
    if rescheduled and event.status == EventStatus.PUBLISHED:
        await _tell(session, event, user, NotificationKind.EVENT_CHANGED)
    await session.commit()
    return await _view(session, slug, user)


async def _tell(session: AsyncSession, event: Event, actor: User, kind: NotificationKind) -> None:
    """Everyone on the list of participants, and the team."""
    repository = EventRepository(session)
    people = {row.user_id for row in await repository.participants_in_order(event.id)}
    people |= {row.user_id for row in await repository.team(event.id) if row.status == TeamStatus.ACCEPTED}
    people.add(event.organizer_id)
    await notify(session, people, actor.id, kind, group=f"{kind}:{event.id}", event_id=event.id)


async def publish(session: AsyncSession, user: User, slug: str) -> EventOut:
    event = await _managed(session, user, slug, EventPermission.PUBLISH)
    if event.status != EventStatus.DRAFT:
        raise Conflict("Опублікувати можна тільки чернетку.", "not_draft")
    # The role in the community may have been taken away since the draft was written.
    if event.community_id is not None:
        owner = await users.get(session, event.organizer_id)
        await communities.host_of(session, owner or user, event.community_id)
    _check_complete(event)
    if event.ends_at is not None and event.ends_at <= datetime.now(UTC):
        message = "Ця подія вже минула. Зміни дати."
        raise Invalid(message, "past", {"ends_at": message})
    event.status = EventStatus.PUBLISHED
    await session.commit()
    return await _view(session, slug, user)


async def cancel(session: AsyncSession, user: User, slug: str) -> EventOut:
    event = await _managed(session, user, slug, EventPermission.CANCEL, moderators=True)
    if event.status != EventStatus.PUBLISHED:
        raise Conflict("Скасувати можна тільки опубліковану подію.", "not_published")
    event.status = EventStatus.CANCELLED
    audit.record(session, user, "event.cancel", "event", event.id, event.title)
    await _tell(session, event, user, NotificationKind.EVENT_CANCELLED)
    await session.commit()
    return await _view(session, slug, user)


async def archive(session: AsyncSession, user: User, slug: str) -> EventOut:
    event = await _managed(session, user, slug, EventPermission.CANCEL)
    over = event.status == EventStatus.PUBLISHED and phase_of(event, datetime.now(UTC)) == "completed"
    if event.status != EventStatus.CANCELLED and not over:
        raise Conflict("В архів іде тільки скасована або завершена подія.", "not_over")
    event.status = EventStatus.ARCHIVED
    await session.commit()
    return await _view(session, slug, user)


async def delete(session: AsyncSession, user: User, slug: str) -> None:
    event = await _managed(session, user, slug, EventPermission.DELETE, moderators=True)
    audit.record(session, user, "event.delete", "event", event.id, event.title)
    await EventRepository(session).remove(event)
    await session.commit()


# Taking part


async def _settle(session: AsyncSession, event: Event) -> None:
    """Brings the list in order. The caller holds the event's lock.

    People who left the community lose their place in its closed event. Once anyone may sign up, requests
    that waited for approval join the queue. Free places go to the front of the queue.
    """
    repository = EventRepository(session)
    rows = await repository.participants_in_order(event.id)
    if event.privacy == EventPrivacy.COMMUNITY:
        ids = [row.user_id for row in rows]
        allowed = {event.organizer_id} | await _members(session, event, ids)
        for row in rows:
            if row.user_id not in allowed:
                await repository.remove(row)
        rows = [row for row in rows if row.user_id in allowed]
    if event.status != EventStatus.PUBLISHED or phase_of(event, datetime.now(UTC)) == "completed":
        return
    if event.registration_mode == RegistrationMode.OPEN:
        for row in rows:
            if row.status == ParticipantStatus.PENDING:
                row.status = ParticipantStatus.WAITLIST
    going = sum(row.status == ParticipantStatus.GOING for row in rows)
    waiting = [row for row in rows if row.status == ParticipantStatus.WAITLIST]
    free = len(waiting) if event.capacity is None else event.capacity - going
    for row in waiting[: max(free, 0)]:
        row.status = ParticipantStatus.GOING
        await _approved(session, event, row, None)
    await session.flush()


async def _place(session: AsyncSession, event: Event) -> ParticipantStatus:
    """Where the next person goes. The caller holds the event's lock."""
    counts = await EventRepository(session).counts([event.id])
    going = counts.get((event.id, ParticipantStatus.GOING), 0)
    full = event.capacity is not None and going >= event.capacity
    return ParticipantStatus.WAITLIST if full else ParticipantStatus.GOING


def _require_running(event: Event) -> None:
    if event.status != EventStatus.PUBLISHED:
        raise Conflict("Участь відкрита тільки в опублікованих подіях.", "not_open")
    if phase_of(event, datetime.now(UTC)) == "completed":
        raise Conflict("Подія вже завершилася.", "finished")


async def take_part(session: AsyncSession, user: User, slug: str) -> EventOut:
    """A place while there is one, otherwise the queue; a request where the organizer approves; and
    accepting an invitation. Asking again changes nothing."""
    event = await _visible(session, user, slug, lock=True)
    _require_running(event)
    # First, so that someone already waiting gets a freed place before a newcomer.
    await _settle(session, event)
    repository = EventRepository(session)
    rows = await repository.participants_in_order(event.id)
    mine = next((row for row in rows if row.user_id == user.id), None)
    if mine is not None and mine.status == ParticipantStatus.INVITED:
        mine.status = await _place(session, event)
        mine.joined_at = datetime.now(UTC)
    elif mine is None:
        manages = EventPermission.PARTICIPANTS in access(event, user, await _roles(session, event, user))
        if not manages and not _window_open(event, datetime.now(UTC)):
            raise Conflict("Реєстрацію зараз закрито.", "registration_closed")
        if not manages and event.registration_mode == RegistrationMode.INVITE:
            raise Forbidden("Участь у цій події — лише за запрошенням.", "invite_only")
        approval = not manages and event.registration_mode == RegistrationMode.APPROVAL
        await repository.add(
            EventParticipant(
                event_id=event.id,
                user_id=user.id,
                status=ParticipantStatus.PENDING if approval else await _place(session, event),
                # Taken after the lock, so the queue follows the order in which places were decided.
                joined_at=datetime.now(UTC),
            )
        )
        if approval:
            await notify(
                session,
                await _reviewers(session, event),
                user.id,
                NotificationKind.REQUEST_NEW,
                group=request_group(event.id),
                subject=f"заявка на участь у події «{event.title}»",
                link=f"/events/{event.slug}",
            )
    if event.starts_at:
        # It counts once it has begun. Imported here: the honours count events, so they import this module.
        from app.modules.achievements import service as honours

        await honours.recount_later(session, user.id, event.starts_at, f"event:{event.id}")
    await session.commit()
    return await _view(session, slug, user)


async def withdraw(session: AsyncSession, user: User, slug: str) -> None:
    """Also withdraws a request and declines an invitation."""
    repository = EventRepository(session)
    event = await repository.by_slug(slug, lock=True)
    if event is None:
        raise NotFound("Подію не знайдено.")
    rows = await repository.participants_in_order(event.id)
    row = next((row for row in rows if row.user_id == user.id), None)
    if row is None:
        # Someone who takes no part learns nothing about a hidden event.
        if not await _may_see(session, event, user):
            raise NotFound("Подію не знайдено.")
        return
    if phase_of(event, datetime.now(UTC)) == "completed":
        raise Conflict("Подія вже завершилася.", "finished")
    await settle_request(session, request_group(event.id), user.id)
    await repository.remove(row)
    await _settle(session, event)
    await session.commit()


async def participants(
    session: AsyncSession, viewer: User | None, slug: str, limit: int, offset: int
) -> tuple[list[ParticipantOut], int]:
    event = await _visible(session, viewer, slug)
    roles = await _roles(session, event, viewer) if viewer else []
    rows, total = await EventRepository(session).participants_page(
        event.id,
        everyone=EventPermission.PARTICIPANTS in access(event, viewer, roles),
        viewer=viewer.id if viewer else None,
        limit=limit,
        offset=offset,
    )
    return [ParticipantOut.of(participant, profile) for participant, profile in rows], total


async def invite(session: AsyncSession, user: User, slug: str, user_slug: str) -> ParticipantOut:
    """Someone who had already asked is approved instead."""
    event = await _managed(session, user, slug, EventPermission.PARTICIPANTS)
    _require_running(event)
    profile = await publications.author(session, user_slug)
    if event.privacy == EventPrivacy.COMMUNITY and not await _members(session, event, [profile.user_id]):
        raise Conflict("Спершу запроси цю людину в спільноту.", "not_member")
    repository = EventRepository(session)
    await _settle(session, event)
    found = await repository.participant_by_slug(event.id, user_slug)
    if found is None:
        participant = EventParticipant(
            event_id=event.id,
            user_id=profile.user_id,
            status=ParticipantStatus.INVITED,
            joined_at=datetime.now(UTC),
        )
        await repository.add(participant)
        await notify(
            session,
            [profile.user_id],
            user.id,
            NotificationKind.EVENT_INVITE,
            group=f"event_invite:{event.id}",
            event_id=event.id,
        )
    else:
        participant = found[0]
        if participant.status == ParticipantStatus.PENDING:
            participant.status = await _place(session, event)
            await _approved(session, event, participant, user.id)
    await session.commit()
    return ParticipantOut.of(participant, profile)


async def approve(session: AsyncSession, user: User, slug: str, user_slug: str) -> ParticipantOut:
    """Lets in someone who asked; with the event full they join the queue."""
    event = await _managed(session, user, slug, EventPermission.PARTICIPANTS)
    _require_running(event)
    await _settle(session, event)
    found = await EventRepository(session).participant_by_slug(event.id, user_slug)
    if found is None:
        raise NotFound("Учасника не знайдено.")
    participant, profile = found
    if participant.status == ParticipantStatus.INVITED:
        raise Conflict("Запрошення приймає сама людина.", "invited")
    if participant.status == ParticipantStatus.PENDING:
        participant.status = await _place(session, event)
    elif participant.status == ParticipantStatus.WAITLIST:
        if await _place(session, event) == ParticipantStatus.WAITLIST:
            raise Conflict("Вільних місць немає.", "full")
        participant.status = ParticipantStatus.GOING
    else:
        await session.commit()
        return ParticipantOut.of(participant, profile)
    await _approved(session, event, participant, user.id)
    await session.commit()
    return ParticipantOut.of(participant, profile)


async def remove_participant(
    session: AsyncSession, user: User, slug: str, user_slug: str, reason: str = ""
) -> None:
    """Refuses a request, takes back an invitation or removes a participant."""
    event = await _managed(session, user, slug, EventPermission.PARTICIPANTS)
    repository = EventRepository(session)
    found = await repository.participant_by_slug(event.id, user_slug)
    if found is None:
        raise NotFound("Учасника не знайдено.")
    await retract(session, found[0].user_id, f"event_invite:{event.id}")
    removed = found[0]
    if removed.status == ParticipantStatus.PENDING:
        await settle_request(session, request_group(event.id), removed.user_id)
        kind, subject = NotificationKind.REQUEST_REJECTED, f"заявка на участь у події «{event.title}»"
        await tell_one(session, event, removed.user_id, kind, user.id, subject, reason)
    elif removed.status != ParticipantStatus.INVITED:
        kind, subject = NotificationKind.MEMBER_REMOVED, f"подія «{event.title}»: тебе прибрано з учасників"
        await tell_one(session, event, removed.user_id, kind, user.id, subject, reason)
    await repository.remove(removed)
    await _settle(session, event)
    await session.commit()


# Favourites


async def add_favourite(session: AsyncSession, user: User, slug: str) -> None:
    event = await _visible(session, user, slug)
    await EventRepository(session).add_favourite_once(event.id, user.id)
    await session.commit()


async def remove_favourite(session: AsyncSession, user: User, slug: str) -> None:
    repository = EventRepository(session)
    event = await repository.by_slug(slug)
    if event is None:
        raise NotFound("Подію не знайдено.")
    if event.id in await repository.favourite_ids(user.id, [event.id]):
        await repository.remove_favourite(event.id, user.id)
        await session.commit()
    elif not await _may_see(session, event, user):
        raise NotFound("Подію не знайдено.")


# Pictures


async def add_image(
    session: AsyncSession, user: User, slug: str, kind: ImageKind, declared: str, data: bytes
) -> EventImageOut:
    """A new cover replaces the old one; gallery pictures are added after the last."""
    event = await _managed(session, user, slug, EventPermission.EDIT)
    purpose = MediaPurpose.EVENT_COVER if kind == ImageKind.COVER else MediaPurpose.EVENT_GALLERY
    media = await media_service.store(session, user.id, purpose, declared, data)
    repository = EventRepository(session)
    existing = await repository.images(event.id, kind)
    position = 0
    if kind == ImageKind.COVER:
        for old in existing:
            await repository.remove(old)
        await media_service.discard(session, [old.media for old in existing])
    else:
        if len(existing) >= MAX_GALLERY:
            raise Conflict(f"У галереї вже {MAX_GALLERY} зображень.", "gallery_full")
        position = max((image.position for image in existing), default=-1) + 1
    image = EventImage(
        id=uuid.uuid4(),
        event_id=event.id,
        kind=kind,
        position=position,
        media_id=media.id,
        media=media,
    )
    await repository.add(image)
    await session.commit()
    return EventImageOut.of(slug, image)


async def image(
    session: AsyncSession, viewer: User | None, slug: str, image_id: uuid.UUID
) -> tuple[bytes, str]:
    event = await _visible(session, viewer, slug)
    found = await EventRepository(session).image(event.id, image_id)
    if found is None:
        raise NotFound("Зображення не знайдено.")
    return await media_service.content(session, found.media), found.content_type


async def delete_image(session: AsyncSession, user: User, slug: str, image_id: uuid.UUID) -> None:
    event = await _managed(session, user, slug, EventPermission.EDIT, moderators=True)
    repository = EventRepository(session)
    found = await repository.image(event.id, image_id)
    if found is None:
        raise NotFound("Зображення не знайдено.")
    if event.organizer_id != user.id:
        audit.record(session, user, "event.image_delete", "event", event.id, event.title)
    await repository.remove(found)
    await media_service.discard(session, [found.media])
    await session.commit()


# For the team.

visible = _visible
view = _view
views = _views


async def settle(session: AsyncSession, slug: str) -> None:
    """Reads the event again, communities and all, and brings its list in order. The caller holds the
    lock."""
    event = await EventRepository(session).by_slug(slug)
    if event is not None:
        await _settle(session, event)


# For the posts module.


@dataclass(frozen=True)
class DiscussionRights:
    takes_part: bool
    announce: bool
    moderate: bool
    closed: bool
    discussion: bool
    # Whose words moderators leave alone.
    protected: uuid.UUID | None = None


async def discussion_rights(session: AsyncSession, user: User, event_id: uuid.UUID) -> DiscussionRights:
    """Who writes under an event: those with a place or in the queue, and those who run it."""
    repository = EventRepository(session)
    event = await repository.by_id(event_id)
    if event is None:
        return DiscussionRights(False, False, False, True, False)
    roles = await _roles(session, event, user)
    permissions = access(event, user, roles)
    status = (await repository.statuses(user.id, [event.id])).get(event.id)
    listed = status in (ParticipantStatus.GOING, ParticipantStatus.WAITLIST)
    staff = user.id == event.organizer_id or any(r.status == TeamStatus.ACCEPTED for r in roles)
    return DiscussionRights(
        takes_part=listed or staff or bool(permissions),
        announce=EventPermission.ANNOUNCE in permissions,
        moderate=EventPermission.DISCUSSION in permissions,
        closed=event.status == EventStatus.ARCHIVED,
        discussion=Feature.DISCUSSION in event.features,
        protected=None if EventPermission.TRANSFER in permissions else event.organizer_id,
    )


async def names(session: AsyncSession, ids: set[uuid.UUID]) -> dict[uuid.UUID, tuple[str, str]]:
    """Slug and title. The caller shows them only beside something the viewer may already read."""
    return await EventRepository(session).names(ids)


# For the other parts of this module.
visible = _visible
views = _views
