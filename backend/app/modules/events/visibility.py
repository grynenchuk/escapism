"""Which events a person may open. Other modules import these rules instead of a repository."""

import uuid

from sqlalchemy import Select, and_, false, or_, select
from sqlalchemy.sql.elements import ColumnElement

from app.modules.communities.visibility import member_community_ids
from app.modules.events.models import (
    CohostStatus,
    Event,
    EventCommunityLink,
    EventPrivacy,
    EventStatus,
    EventTeamMember,
    TeamStatus,
)
from app.modules.users.models import User, UserStatus


def organizer_is_active() -> ColumnElement[bool]:
    return Event.organizer_id.in_(select(User.id).where(User.status == UserStatus.ACTIVE))


def in_my_community(viewer: uuid.UUID | None) -> ColumnElement[bool]:
    """Run by a community this person belongs to."""
    if viewer is None:
        return false()
    mine = member_community_ids(viewer)
    shared = select(EventCommunityLink.event_id).where(
        EventCommunityLink.status == CohostStatus.ACCEPTED, EventCommunityLink.community_id.in_(mine)
    )
    return or_(Event.community_id.in_(mine), Event.id.in_(shared))


def on_team_of(viewer: uuid.UUID) -> ColumnElement[bool]:
    """Invited or accepted: enough to open the event."""
    return Event.id.in_(
        select(EventTeamMember.event_id).where(
            EventTeamMember.user_id == viewer, EventTeamMember.status != TeamStatus.DECLINED
        )
    )


def open_to(viewer: uuid.UUID | None) -> ColumnElement[bool]:
    """Events this person may open by their address, their own included."""
    open_to_all = and_(
        Event.status != EventStatus.DRAFT,
        organizer_is_active(),
        or_(Event.privacy != EventPrivacy.COMMUNITY, in_my_community(viewer)),
    )
    if viewer is None:
        return open_to_all
    return or_(Event.organizer_id == viewer, on_team_of(viewer), open_to_all)


def open_event_ids(viewer: uuid.UUID | None) -> Select[tuple[uuid.UUID]]:
    return select(Event.id).where(open_to(viewer))


def listed_event_ids(viewer: uuid.UUID | None) -> Select[tuple[uuid.UUID]]:
    """Events that may be named outside their own page: an unlisted one is known only by its link."""
    ours = false() if viewer is None else or_(Event.organizer_id == viewer, on_team_of(viewer))
    return select(Event.id).where(open_to(viewer), or_(Event.privacy != EventPrivacy.UNLISTED, ours))
