"""What a person may do with one event. Roles are named sets of permissions, defined here only.

None of this gives any right outside the event.
"""

from collections.abc import Iterable, Sequence
from enum import StrEnum

from app.modules.events.models import EventTeamMember, TeamRole, TeamStatus


class EventPermission(StrEnum):
    SETTINGS = "event.settings"  # who sees it, which communities, which parts are on; the team log
    DELETE = "event.delete"
    TRANSFER = "event.transfer"
    EDIT = "event.edit"
    PUBLISH = "event.publish"
    CANCEL = "event.cancel"
    TEAM_MANAGE = "team.manage"
    PARTICIPANTS = "participants.manage"
    ANNOUNCE = "announce"
    DISCUSSION = "discussion.moderate"
    COMPETITION = "competition.manage"
    SCREEN = "submission.screen"
    DISQUALIFY = "submission.disqualify"
    JURY = "jury.manage"
    REVIEW = "review.write"
    REVIEW_ALL = "review.read_all"
    CONFIRM_RESULTS = "results.confirm"
    PUBLISH_RESULTS = "results.publish"


P = EventPermission
_COORDINATOR = frozenset({P.PARTICIPANTS, P.COMPETITION, P.SCREEN, P.DISQUALIFY})
_CO_ORGANIZER = _COORDINATOR | {P.EDIT, P.ANNOUNCE, P.DISCUSSION}
_ORGANIZER = _CO_ORGANIZER | {P.PUBLISH, P.CANCEL, P.TEAM_MANAGE, P.JURY, P.REVIEW_ALL, P.PUBLISH_RESULTS}
OWNER = _ORGANIZER | {P.SETTINGS, P.DELETE, P.TRANSFER}

ROLE_PERMISSIONS: dict[TeamRole, frozenset[EventPermission]] = {
    TeamRole.ORGANIZER: _ORGANIZER,
    TeamRole.CO_ORGANIZER: _CO_ORGANIZER,
    TeamRole.COORDINATOR: _COORDINATOR,
    TeamRole.MODERATOR: frozenset({P.DISCUSSION}),
    TeamRole.JURY_CHAIR: frozenset(
        {P.SCREEN, P.DISQUALIFY, P.JURY, P.REVIEW, P.REVIEW_ALL, P.CONFIRM_RESULTS}
    ),
    TeamRole.JURY: frozenset({P.REVIEW}),
}

# A role is given, changed and taken away only by someone who stands above it.
OWNER_RANK = 5
RANK: dict[TeamRole, int] = {
    TeamRole.ORGANIZER: 4,
    TeamRole.CO_ORGANIZER: 3,
    TeamRole.COORDINATOR: 2,
    TeamRole.MODERATOR: 2,
    TeamRole.JURY_CHAIR: 2,
    TeamRole.JURY: 1,
}

# These two roles may be narrowed to parts of the event.
SCOPED_ROLES = frozenset({TeamRole.CO_ORGANIZER, TeamRole.COORDINATOR})
SCOPES: dict[str, frozenset[EventPermission]] = {
    "participants": frozenset({P.PARTICIPANTS}),
    "competitions": frozenset({P.COMPETITION, P.SCREEN, P.DISQUALIFY}),
}
# What can be handed to someone on top of their role. The owner's own rights cannot.
DELEGATABLE = _ORGANIZER - {P.TEAM_MANAGE}


def permissions_of_role(
    role: TeamRole, scopes: Sequence[str], extra: Iterable[str]
) -> frozenset[EventPermission]:
    granted = ROLE_PERMISSIONS[role]
    if scopes and role in SCOPED_ROLES:
        granted = frozenset().union(*(SCOPES[scope] for scope in scopes if scope in SCOPES)) & granted
    return granted | {P(name) for name in extra if name in DELEGATABLE}


def permissions_of_team(rows: Iterable[EventTeamMember]) -> frozenset[EventPermission]:
    """Only accepted roles count."""
    granted: frozenset[EventPermission] = frozenset()
    for row in rows:
        if row.status == TeamStatus.ACCEPTED:
            granted |= permissions_of_role(TeamRole(row.role), row.scopes, row.extra_permissions)
    return granted
