"""Every query and every new or deleted event, participant, favourite or picture."""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import Select, and_, case, delete, false, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.events.models import (
    CohostStatus,
    Event,
    EventCommunityLink,
    EventFavourite,
    EventImage,
    EventParticipant,
    EventPrivacy,
    EventStatus,
    EventTeamMember,
    ImageKind,
    ParticipantStatus,
)
from app.modules.events.visibility import in_my_community, on_team_of, open_to, organizer_is_active
from app.modules.users.models import Profile, User, UserStatus

Row = Event | EventParticipant | EventImage | EventTeamMember | EventCommunityLink


@dataclass(frozen=True)
class Filters:
    q: str = ""
    type: str | None = None
    category: str = ""
    phase: str | None = None
    community_id: uuid.UUID | None = None


async def count_joined(session: AsyncSession, user_id: uuid.UUID) -> int:
    """Events already begun, organised by someone else, that this person signed up for."""
    found = await session.scalar(
        select(func.count())
        .select_from(EventParticipant)
        .join(Event, Event.id == EventParticipant.event_id)
        .where(
            EventParticipant.user_id == user_id,
            EventParticipant.status == ParticipantStatus.GOING,
            Event.status == EventStatus.PUBLISHED,
            Event.organizer_id != user_id,
            Event.starts_at <= func.now(),
        )
    )
    return found or 0


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class EventRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def by_slug(self, slug: str, *, lock: bool = False) -> Event | None:
        """With `lock`, others who want to change who takes part wait until this transaction ends."""
        query = select(Event).where(Event.slug == slug).execution_options(populate_existing=True)
        if lock:
            query = query.with_for_update()
        rows = await self.session.scalars(query)
        return rows.first()

    async def by_id(self, event_id: uuid.UUID) -> Event | None:
        rows = await self.session.scalars(
            select(Event).where(Event.id == event_id).execution_options(populate_existing=True)
        )
        return rows.first()

    async def names(self, ids: set[uuid.UUID]) -> dict[uuid.UUID, tuple[str, str]]:
        if not ids:
            return {}
        rows = await self.session.execute(select(Event.id, Event.slug, Event.title).where(Event.id.in_(ids)))
        return {event_id: (slug, title) for event_id, slug, title in rows}

    async def catalogue(
        self, viewer: uuid.UUID | None, filters: Filters, now: datetime, limit: int, offset: int
    ) -> tuple[list[Event], int]:
        query = select(Event).where(
            Event.status == EventStatus.PUBLISHED,
            organizer_is_active(),
            or_(
                Event.privacy == EventPrivacy.PUBLIC,
                and_(Event.privacy == EventPrivacy.COMMUNITY, in_my_community(viewer)),
            ),
        )
        return await self._page(query, filters, now, limit, offset)

    async def mine(
        self, viewer: uuid.UUID, filters: Filters, now: datetime, limit: int, offset: int
    ) -> tuple[list[Event], int]:
        """Organized by me, one where I have a role, or one where my name is on the list."""
        listed = select(EventParticipant.event_id).where(EventParticipant.user_id == viewer)
        ours = or_(Event.organizer_id == viewer, Event.id.in_(listed), on_team_of(viewer))
        query = select(Event).where(ours, open_to(viewer))
        return await self._page(query, filters, now, limit, offset)

    async def favourites(
        self, viewer: uuid.UUID, filters: Filters, now: datetime, limit: int, offset: int
    ) -> tuple[list[Event], int]:
        saved = select(EventFavourite.event_id).where(EventFavourite.user_id == viewer)
        query = select(Event).where(Event.id.in_(saved), open_to(viewer))
        return await self._page(query, filters, now, limit, offset)

    async def _page(
        self, query: Select[tuple[Event]], filters: Filters, now: datetime, limit: int, offset: int
    ) -> tuple[list[Event], int]:
        if filters.q.strip():
            pattern = f"%{_escape_like(filters.q.strip())}%"
            query = query.where(
                or_(Event.title.ilike(pattern, escape="\\"), Event.summary.ilike(pattern, escape="\\"))
            )
        if filters.type:
            query = query.where(Event.type == filters.type)
        if filters.category:
            query = query.where(Event.category == filters.category)
        if filters.community_id:
            shared = select(EventCommunityLink.event_id).where(
                EventCommunityLink.status == CohostStatus.ACCEPTED,
                EventCommunityLink.community_id == filters.community_id,
            )
            query = query.where(or_(Event.community_id == filters.community_id, Event.id.in_(shared)))
        if filters.phase == "upcoming":
            query = query.where(or_(Event.starts_at.is_(None), Event.starts_at > now))
        elif filters.phase == "live":
            query = query.where(Event.starts_at <= now, Event.ends_at > now)
        elif filters.phase == "completed":
            query = query.where(Event.ends_at <= now)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        # What is not over yet comes first, nearest first; the past follows, latest first.
        over = func.coalesce(Event.ends_at <= now, false())
        ordered = query.order_by(
            over,
            case((over, None), else_=Event.starts_at).asc().nulls_last(),
            Event.starts_at.desc(),
            Event.id,
        )
        rows = await self.session.scalars(ordered.limit(limit).offset(offset))
        return list(rows), total or 0

    async def invited_to_cohost(self, community_id: uuid.UUID, limit: int, offset: int) -> list[Event]:
        asked = select(EventCommunityLink.event_id).where(
            EventCommunityLink.community_id == community_id,
            EventCommunityLink.status == CohostStatus.INVITED,
        )
        rows = await self.session.scalars(
            select(Event)
            .where(Event.id.in_(asked), Event.status != EventStatus.DRAFT, organizer_is_active())
            .order_by(Event.starts_at, Event.id)
            .limit(limit)
            .offset(offset)
        )
        return list(rows)

    # Team

    async def team_of(
        self, user_id: uuid.UUID, ids: Sequence[uuid.UUID]
    ) -> dict[uuid.UUID, list[EventTeamMember]]:
        """This person's roles, by event."""
        roles: dict[uuid.UUID, list[EventTeamMember]] = {}
        if ids:
            rows = await self.session.scalars(
                select(EventTeamMember)
                .where(EventTeamMember.user_id == user_id, EventTeamMember.event_id.in_(ids))
                .order_by(EventTeamMember.role)
                .execution_options(populate_existing=True)
            )
            for row in rows:
                roles.setdefault(row.event_id, []).append(row)
        return roles

    async def team(self, event_id: uuid.UUID) -> list[EventTeamMember]:
        rows = await self.session.scalars(
            select(EventTeamMember)
            .where(EventTeamMember.event_id == event_id)
            .order_by(EventTeamMember.created_at, EventTeamMember.user_id, EventTeamMember.role)
            .execution_options(populate_existing=True)
        )
        return list(rows)

    # Participants

    async def counts(self, ids: Sequence[uuid.UUID]) -> dict[tuple[uuid.UUID, str], int]:
        if not ids:
            return {}
        rows = await self.session.execute(
            select(EventParticipant.event_id, EventParticipant.status, func.count())
            .where(EventParticipant.event_id.in_(ids))
            .group_by(EventParticipant.event_id, EventParticipant.status)
        )
        return {(event_id, status): count for event_id, status, count in rows}

    async def statuses(self, user_id: uuid.UUID, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, str]:
        if not ids:
            return {}
        rows = await self.session.execute(
            select(EventParticipant.event_id, EventParticipant.status).where(
                EventParticipant.user_id == user_id, EventParticipant.event_id.in_(ids)
            )
        )
        return {event_id: status for event_id, status in rows}

    async def participants_in_order(self, event_id: uuid.UUID) -> list[EventParticipant]:
        rows = await self.session.scalars(
            select(EventParticipant)
            .where(EventParticipant.event_id == event_id)
            .order_by(EventParticipant.joined_at, EventParticipant.user_id)
            .execution_options(populate_existing=True)
        )
        return list(rows)

    async def participant_by_slug(
        self, event_id: uuid.UUID, user_slug: str
    ) -> tuple[EventParticipant, Profile] | None:
        rows = await self.session.execute(
            select(EventParticipant, Profile)
            .join(Profile, Profile.user_id == EventParticipant.user_id)
            .where(EventParticipant.event_id == event_id, Profile.slug == user_slug)
            .execution_options(populate_existing=True)
        )
        row = rows.first()
        return (row[0], row[1]) if row else None

    async def participants_page(
        self, event_id: uuid.UUID, *, everyone: bool, viewer: uuid.UUID | None, limit: int, offset: int
    ) -> tuple[list[tuple[EventParticipant, Profile]], int]:
        """Unless `everyone`: the viewer's own line, and public profiles with a place or in the queue."""
        query = (
            select(EventParticipant, Profile)
            .join(Profile, Profile.user_id == EventParticipant.user_id)
            .join(User, User.id == EventParticipant.user_id)
            .where(EventParticipant.event_id == event_id, User.status == UserStatus.ACTIVE)
        )
        if not everyone:
            shown = and_(
                Profile.is_public.is_(True),
                EventParticipant.status.in_([ParticipantStatus.GOING, ParticipantStatus.WAITLIST]),
            )
            query = query.where(shown if viewer is None else or_(shown, Profile.user_id == viewer))
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        queue = (
            EventParticipant.status != ParticipantStatus.GOING,
            EventParticipant.joined_at,
            Profile.user_id,
        )
        rows = await self.session.execute(query.order_by(*queue).limit(limit).offset(offset))
        return [(participant, profile) for participant, profile in rows], total or 0

    # Favourites

    async def favourite_ids(self, user_id: uuid.UUID, ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
        if not ids:
            return set()
        rows = await self.session.scalars(
            select(EventFavourite.event_id).where(
                EventFavourite.user_id == user_id, EventFavourite.event_id.in_(ids)
            )
        )
        return set(rows)

    async def add_favourite_once(self, event_id: uuid.UUID, user_id: uuid.UUID) -> None:
        await self.session.execute(
            insert(EventFavourite)
            .values(event_id=event_id, user_id=user_id)
            .on_conflict_do_nothing(index_elements=["event_id", "user_id"])
        )

    async def remove_favourite(self, event_id: uuid.UUID, user_id: uuid.UUID) -> None:
        await self.session.execute(
            delete(EventFavourite).where(
                EventFavourite.event_id == event_id, EventFavourite.user_id == user_id
            )
        )

    # Pictures

    async def image(self, event_id: uuid.UUID, image_id: uuid.UUID) -> EventImage | None:
        rows = await self.session.scalars(
            select(EventImage)
            .where(EventImage.id == image_id, EventImage.event_id == event_id)
            .execution_options(populate_existing=True)
        )
        return rows.first()

    async def images(self, event_id: uuid.UUID, kind: ImageKind) -> list[EventImage]:
        rows = await self.session.scalars(
            select(EventImage).where(EventImage.event_id == event_id, EventImage.kind == kind)
        )
        return list(rows)

    async def add(self, row: Row) -> None:
        self.session.add(row)
        await self.session.flush()

    async def remove(self, row: Row) -> None:
        await self.session.delete(row)
        await self.session.flush()
