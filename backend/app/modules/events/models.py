"""Events, who takes part, who saved them, and their pictures."""

import uuid
from datetime import date, datetime
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of
from app.modules.communities.models import Community
from app.modules.media.models import Media
from app.modules.users.models import Profile


class EventType(StrEnum):
    SOCIAL = "social"
    MEETUP = "meetup"
    COMPETITION = "competition"
    TOURNAMENT = "tournament"
    HACKATHON = "hackathon"
    WORKSHOP = "workshop"
    CONFERENCE = "conference"
    EXHIBITION = "exhibition"
    EDUCATIONAL = "educational"
    COMMUNITY = "community"
    OTHER = "other"


class EventStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    CANCELLED = "cancelled"
    ARCHIVED = "archived"


class EventPrivacy(StrEnum):
    PUBLIC = "public"
    UNLISTED = "unlisted"
    COMMUNITY = "community"


class EventFormat(StrEnum):
    OFFLINE = "offline"
    ONLINE = "online"
    HYBRID = "hybrid"


class RegistrationMode(StrEnum):
    OPEN = "open"
    APPROVAL = "approval"
    INVITE = "invite"


class ParticipantStatus(StrEnum):
    GOING = "going"
    WAITLIST = "waitlist"
    PENDING = "pending"  # asked, waiting for the organizer
    INVITED = "invited"


class ImageKind(StrEnum):
    COVER = "cover"
    GALLERY = "gallery"


class TeamRole(StrEnum):
    """The owner is `events.organizer_id` and has no row."""

    ORGANIZER = "organizer"
    CO_ORGANIZER = "co_organizer"
    COORDINATOR = "coordinator"
    MODERATOR = "moderator"
    JURY_CHAIR = "jury_chair"
    JURY = "jury"


class TeamStatus(StrEnum):
    INVITED = "invited"
    ACCEPTED = "accepted"
    DECLINED = "declined"


class CohostStatus(StrEnum):
    INVITED = "invited"
    ACCEPTED = "accepted"


class HighlightKind(StrEnum):
    DAY = "day"
    WEEK = "week"
    MONTH = "month"
    CUSTOM = "custom"  # any period, under its own heading


class Feature(StrEnum):
    """The parts of an event's page that are switched on."""

    DISCUSSION = "discussion"
    COMPETITIONS = "competitions"
    JURY = "jury"
    VOTING = "voting"
    RESULTS = "results"


class Event(Base):
    __tablename__ = "events"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    title: Mapped[str] = mapped_column(String(180))
    summary: Mapped[str] = mapped_column(String(240), default="", server_default="")
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    category: Mapped[str] = mapped_column(String(60), default="", server_default="")
    tags: Mapped[list[str]] = mapped_column(ARRAY(String(40)), default=list, server_default=text("'{}'"))
    type: Mapped[str] = mapped_column(String(12), default=EventType.OTHER, server_default="other")
    status: Mapped[str] = mapped_column(String(10), default=EventStatus.DRAFT, server_default="draft")
    privacy: Mapped[str] = mapped_column(String(10), default=EventPrivacy.PUBLIC, server_default="public")
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    timezone: Mapped[str] = mapped_column(String(64), default="Europe/Kyiv", server_default="Europe/Kyiv")
    format: Mapped[str] = mapped_column(String(8), default=EventFormat.OFFLINE, server_default="offline")
    location: Mapped[str] = mapped_column(String(300), default="", server_default="")
    online_url: Mapped[str] = mapped_column(String(500), default="", server_default="")
    organizer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    community_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("communities.id", ondelete="SET NULL"), index=True
    )
    capacity: Mapped[int | None] = mapped_column(Integer)
    registration_mode: Mapped[str] = mapped_column(
        String(10), default=RegistrationMode.OPEN, server_default="open"
    )
    registration_opens_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    registration_closes_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    terms: Mapped[str] = mapped_column(Text, default="", server_default="")
    price_minor: Mapped[int | None] = mapped_column(Integer)
    currency: Mapped[str] = mapped_column(String(3), default="UAH", server_default="UAH")
    features: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default=text("'[]'"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    organizer: Mapped[Profile] = relationship(
        primaryjoin="foreign(Event.organizer_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )
    community: Mapped[Community | None] = relationship(viewonly=True, lazy="selectin")
    cohosts: Mapped[list["EventCommunityLink"]] = relationship(
        order_by="(EventCommunityLink.created_at, EventCommunityLink.community_id)",
        viewonly=True,
        lazy="selectin",
    )
    images: Mapped[list["EventImage"]] = relationship(
        order_by="(EventImage.kind, EventImage.position, EventImage.id)", viewonly=True, lazy="selectin"
    )

    __table_args__ = (
        CheckConstraint(one_of("type", EventType), name="type"),
        CheckConstraint(one_of("status", EventStatus), name="status"),
        CheckConstraint(one_of("privacy", EventPrivacy), name="privacy"),
        CheckConstraint(one_of("format", EventFormat), name="format"),
        CheckConstraint(one_of("registration_mode", RegistrationMode), name="registration_mode"),
        CheckConstraint("ends_at > starts_at", name="ends_after_start"),
        CheckConstraint("registration_closes_at > registration_opens_at", name="registration_window"),
        CheckConstraint(
            "status = 'draft' or (starts_at is not null and ends_at is not null)", name="published_has_dates"
        ),
        CheckConstraint("capacity > 0", name="capacity"),
        CheckConstraint("price_minor >= 0", name="price"),
        Index("ix_events_status_starts", "status", "starts_at"),
    )


class EventParticipant(Base):
    __tablename__ = "event_participants"

    event_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    status: Mapped[str] = mapped_column(String(10))
    # Also the place in the queue.
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(one_of("status", ParticipantStatus), name="status"),
        Index("ix_event_participants_user_id", "user_id"),
    )


class EventFavourite(Base):
    __tablename__ = "event_favourites"

    event_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (Index("ix_event_favourites_user_id", "user_id"),)


class EventImage(Base):
    __tablename__ = "event_images"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(10))
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    media_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("media.id"), index=True)

    media: Mapped[Media] = relationship(viewonly=True, lazy="selectin")

    @property
    def content_type(self) -> str:
        return self.media.content_type

    __table_args__ = (
        CheckConstraint(one_of("kind", ImageKind), name="kind"),
        Index("uq_event_images_cover", "event_id", unique=True, postgresql_where=text("kind = 'cover'")),
    )


class EventTeamMember(Base):
    """One role of one person in one event. A person may hold several."""

    __tablename__ = "event_team"

    event_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(16), primary_key=True)
    status: Mapped[str] = mapped_column(String(10), default=TeamStatus.INVITED, server_default="invited")
    # Parts of the event a co-organizer or coordinator is limited to. Empty: the whole role.
    scopes: Mapped[list[str]] = mapped_column(ARRAY(String(60)), default=list, server_default=text("'{}'"))
    extra_permissions: Mapped[list[str]] = mapped_column(
        ARRAY(String(40)), default=list, server_default=text("'{}'")
    )
    invited_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    profile: Mapped[Profile] = relationship(
        primaryjoin="foreign(EventTeamMember.user_id) == Profile.user_id", viewonly=True, lazy="selectin"
    )

    __table_args__ = (
        CheckConstraint(one_of("role", TeamRole), name="role"),
        CheckConstraint(one_of("status", TeamStatus), name="status"),
        Index("ix_event_team_user_id", "user_id"),
    )


class EventCommunityLink(Base):
    """A community that runs the event together with the main one (`events.community_id`)."""

    __tablename__ = "event_communities"

    event_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), primary_key=True)
    community_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("communities.id", ondelete="CASCADE"), primary_key=True
    )
    status: Mapped[str] = mapped_column(String(10))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    community: Mapped[Community] = relationship(viewonly=True, lazy="selectin")

    __table_args__ = (
        CheckConstraint(one_of("status", CohostStatus), name="status"),
        Index("ix_event_communities_community_id", "community_id"),
    )


class EventHighlight(Base):
    """The event of a day, a week, a month or another period, chosen by an administrator."""

    __tablename__ = "event_highlights"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(8))
    # Both days are included, in Kyiv.
    starts: Mapped[date] = mapped_column(Date)
    ends: Mapped[date] = mapped_column(Date)
    # The heading of a custom period.
    label: Mapped[str] = mapped_column(String(60), default="", server_default="")
    note: Mapped[str] = mapped_column(String(240), default="", server_default="")
    chosen_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(one_of("kind", HighlightKind), name="kind"),
        CheckConstraint("ends >= starts", name="period"),
        CheckConstraint("(kind = 'custom') = (label <> '')", name="label"),
        # One event of a day, of a week, of a month.
        Index(
            "uq_event_highlights_period",
            "kind",
            "starts",
            unique=True,
            postgresql_where=text("kind <> 'custom'"),
        ),
        Index("ix_event_highlights_ends", "ends"),
    )
