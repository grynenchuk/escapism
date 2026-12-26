"""API shapes for events."""

import uuid
from collections.abc import Sequence
from datetime import date, datetime
from typing import Annotated, Any, Literal
from urllib.parse import urlsplit
from zoneinfo import available_timezones

from pydantic import AfterValidator, AwareDatetime, Field

from app.api.schemas import In
from app.modules.communities.models import Community, CommunityPrivacy
from app.modules.communities.schemas import ProfileSlug, Tags
from app.modules.events.models import (
    CohostStatus,
    Event,
    EventCommunityLink,
    EventFormat,
    EventImage,
    EventParticipant,
    EventPrivacy,
    EventStatus,
    EventTeamMember,
    EventType,
    Feature,
    HighlightKind,
    ImageKind,
    ParticipantStatus,
    RegistrationMode,
    TeamRole,
    TeamStatus,
)
from app.modules.events.permissions import EventPermission
from app.modules.publications.schemas import AuthorOut
from app.modules.users.models import Profile

Phase = Literal["upcoming", "live", "completed"]


def _timezone(value: str) -> str:
    if value not in available_timezones():
        raise ValueError("unknown timezone")
    return value


def _web_address(value: str) -> str:
    """Only http and https, so that a link can never run a script."""
    if value:
        parts = urlsplit(value)
        if parts.scheme not in ("http", "https") or not parts.hostname or any(c.isspace() for c in value):
            raise ValueError("not a web address")
    return value


TimeZone = Annotated[str, Field(max_length=64), AfterValidator(_timezone)]
WebAddress = Annotated[str, Field(max_length=500), AfterValidator(_web_address)]
Currency = Annotated[str, Field(pattern="^[A-Z]{3}$")]
Capacity = Annotated[int, Field(ge=1, le=1_000_000)]
Price = Annotated[int, Field(ge=0, le=1_000_000_000)]


class EventCreate(In):
    """A draft. Only the title is needed until it is published."""

    title: str = Field(min_length=1, max_length=180)
    summary: str = Field("", max_length=240)
    description: str = Field("", max_length=10_000)
    category: str = Field("", max_length=60)
    tags: Tags = Field(default_factory=list)
    type: EventType = EventType.OTHER
    privacy: EventPrivacy = EventPrivacy.PUBLIC
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    timezone: TimeZone = "Europe/Kyiv"
    format: EventFormat = EventFormat.OFFLINE
    location: str = Field("", max_length=300)
    online_url: WebAddress | None = None
    community_id: uuid.UUID | None = None
    capacity: Capacity | None = None
    registration_mode: RegistrationMode = RegistrationMode.OPEN
    registration_opens_at: AwareDatetime | None = None
    registration_closes_at: AwareDatetime | None = None
    terms: str = Field("", max_length=5000)
    price_minor: Price | None = None
    currency: Currency = "UAH"
    # Left out: decided by the type.
    features: list[Feature] | None = None


class EventUpdate(In):
    """A field that is left out stays as it is. Null clears the dates, `online_url`, `community_id`,
    `capacity`, the registration window and `price_minor`, and changes nothing elsewhere."""

    title: str | None = Field(None, min_length=1, max_length=180)
    summary: str | None = Field(None, max_length=240)
    description: str | None = Field(None, max_length=10_000)
    category: str | None = Field(None, max_length=60)
    tags: Tags | None = None
    type: EventType | None = None
    privacy: EventPrivacy | None = None
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    timezone: TimeZone | None = None
    format: EventFormat | None = None
    location: str | None = Field(None, max_length=300)
    online_url: WebAddress | None = None
    community_id: uuid.UUID | None = None
    capacity: Capacity | None = None
    registration_mode: RegistrationMode | None = None
    registration_opens_at: AwareDatetime | None = None
    registration_closes_at: AwareDatetime | None = None
    terms: str | None = Field(None, max_length=5000)
    price_minor: Price | None = None
    currency: Currency | None = None
    features: list[Feature] | None = None


class ParticipantUpdate(In):
    """`going` approves a request or moves someone up from the queue."""

    status: Literal["going"]


class EventInvitation(In):
    user_slug: ProfileSlug


class EventCommunity(In):
    id: uuid.UUID
    slug: str
    name: str
    privacy: CommunityPrivacy

    @classmethod
    def of(cls, row: Community) -> "EventCommunity":
        return cls(id=row.id, slug=row.slug, name=row.name, privacy=CommunityPrivacy(row.privacy))


class EventImageOut(In):
    id: uuid.UUID
    kind: ImageKind
    position: int
    content_type: str
    url: str

    @classmethod
    def of(cls, slug: str, image: EventImage) -> "EventImageOut":
        return cls(
            id=image.id,
            kind=ImageKind(image.kind),
            position=image.position,
            content_type=image.content_type,
            url=f"/api/v1/events/{slug}/images/{image.id}",
        )


class EventCohost(In):
    """A community that runs the event together with the main one."""

    id: uuid.UUID
    slug: str
    name: str
    privacy: CommunityPrivacy
    status: CohostStatus

    @classmethod
    def of(cls, link: EventCommunityLink) -> "EventCohost":
        row = link.community
        return cls(
            id=row.id,
            slug=row.slug,
            name=row.name,
            privacy=CommunityPrivacy(row.privacy),
            status=CohostStatus(link.status),
        )


class MyRole(In):
    role: TeamRole
    status: TeamStatus


Scope = Literal["participants", "competitions"]


class TeamMemberOut(In):
    user: AuthorOut
    role: TeamRole
    status: TeamStatus
    # Told to the team only.
    scopes: list[str]
    extra_permissions: list[EventPermission]

    @classmethod
    def of(cls, row: EventTeamMember, *, detailed: bool) -> "TeamMemberOut":
        return cls(
            user=AuthorOut.of(row.profile),
            role=TeamRole(row.role),
            status=TeamStatus(row.status),
            scopes=row.scopes if detailed else [],
            extra_permissions=[EventPermission(p) for p in row.extra_permissions] if detailed else [],
        )


class TeamInvitation(In):
    user_slug: ProfileSlug
    role: TeamRole
    scopes: list[Scope] = Field(default_factory=list, max_length=5)
    extra_permissions: list[EventPermission] = Field(default_factory=list, max_length=20)


class TeamChange(In):
    scopes: list[Scope] | None = Field(None, max_length=5)
    extra_permissions: list[EventPermission] | None = Field(None, max_length=20)


class TeamAnswer(In):
    role: TeamRole
    accept: bool


class Transfer(In):
    user_slug: ProfileSlug


class TeamLogOut(In):
    action: str
    actor: str
    details: dict[str, Any]
    created_at: datetime


class EventOut(In):
    id: uuid.UUID
    slug: str
    title: str
    summary: str
    description: str
    category: str
    tags: list[str]
    type: EventType
    status: EventStatus
    privacy: EventPrivacy
    starts_at: datetime | None
    ends_at: datetime | None
    timezone: str
    format: EventFormat
    location: str
    # Null when there is none, or when this viewer may not have it yet.
    online_url: str | None
    organizer_id: uuid.UUID
    community_id: uuid.UUID | None
    capacity: int | None
    registration_mode: RegistrationMode
    registration_opens_at: datetime | None
    registration_closes_at: datetime | None
    terms: str
    price_minor: int | None
    currency: str
    created_at: datetime
    updated_at: datetime
    phase: Phase
    # Whether signing up is possible now, the organizer's approval or invitation aside.
    registration_open: bool
    participants_count: int
    waitlist_count: int
    my_status: ParticipantStatus | None
    is_favourite: bool
    can_manage: bool
    organizer: AuthorOut
    community: EventCommunity | None
    cover_url: str | None
    images: list[EventImageOut]
    features: list[Feature]
    co_communities: list[EventCohost]
    # The viewer's own roles in the team, and what they allow. `can_manage` is `event.edit`.
    my_roles: list[MyRole]
    my_permissions: list[EventPermission]

    @classmethod
    def of(
        cls,
        row: Event,
        *,
        phase: Phase,
        registration_open: bool,
        going: int,
        waiting: int,
        my_status: str | None,
        is_favourite: bool,
        can_manage: bool,
        show_link: bool,
        community: Community | None,
        cohosts: Sequence[EventCommunityLink] = (),
        roles: Sequence[EventTeamMember] = (),
        permissions: frozenset[EventPermission] = frozenset(),
    ) -> "EventOut":
        """`community` is the event's community if this viewer may know about it, else None."""
        images = [EventImageOut.of(row.slug, image) for image in row.images]
        return cls(
            id=row.id,
            slug=row.slug,
            title=row.title,
            summary=row.summary,
            description=row.description,
            category=row.category,
            tags=row.tags,
            type=EventType(row.type),
            status=EventStatus(row.status),
            privacy=EventPrivacy(row.privacy),
            starts_at=row.starts_at,
            ends_at=row.ends_at,
            timezone=row.timezone,
            format=EventFormat(row.format),
            location=row.location,
            online_url=(row.online_url or None) if show_link else None,
            organizer_id=row.organizer_id,
            community_id=community.id if community else None,
            capacity=row.capacity,
            registration_mode=RegistrationMode(row.registration_mode),
            registration_opens_at=row.registration_opens_at,
            registration_closes_at=row.registration_closes_at,
            terms=row.terms,
            price_minor=row.price_minor,
            currency=row.currency,
            created_at=row.created_at,
            updated_at=row.updated_at,
            phase=phase,
            registration_open=registration_open,
            participants_count=going,
            waitlist_count=waiting,
            my_status=ParticipantStatus(my_status) if my_status else None,
            is_favourite=is_favourite,
            can_manage=can_manage,
            organizer=AuthorOut.of(row.organizer),
            community=EventCommunity.of(community) if community else None,
            cover_url=next((image.url for image in images if image.kind == ImageKind.COVER), None),
            images=images,
            features=[Feature(name) for name in row.features],
            co_communities=[EventCohost.of(link) for link in cohosts],
            my_roles=[MyRole(role=TeamRole(r.role), status=TeamStatus(r.status)) for r in roles],
            my_permissions=sorted(permissions),
        )


class Removal(In):
    """Why a request is refused or a participant removed; they are told."""

    reason: str = Field(default="", max_length=500)


class ParticipantOut(In):
    user: AuthorOut
    status: ParticipantStatus
    joined_at: datetime

    @classmethod
    def of(cls, participant: EventParticipant, profile: Profile) -> "ParticipantOut":
        return cls(
            user=AuthorOut.of(profile),
            status=ParticipantStatus(participant.status),
            joined_at=participant.joined_at,
        )


class HighlightCreate(In):
    kind: HighlightKind
    # Any day of the week or the month will do. Left out: today.
    starts: date | None = None
    # The last day and the heading: for a custom period only.
    ends: date | None = None
    label: str = Field("", max_length=60)
    note: str = Field("", max_length=240)


class HighlightOut(In):
    id: uuid.UUID
    kind: HighlightKind
    starts: date
    ends: date
    label: str
    note: str
    event: EventOut
