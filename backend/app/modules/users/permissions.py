"""What an account may do: roles, permissions, rank and publishing standing (architecture decision A3).

Permissions are granular and checked by services. Roles are named sets of permissions, defined here and only
here, so no database edit can widen a role. Everyone signed in is a reader.
"""

from collections.abc import Iterable
from enum import StrEnum

from app.core.errors import Forbidden
from app.modules.publications.publishing import AuthorStanding, PublishingRight
from app.modules.users.models import Profile, Role, User


class Permission(StrEnum):
    WORK_CREATE = "work.create"
    WORK_REVIEW = "work.review"
    WORK_PUBLISH = "work.publish"
    WORK_FEATURE = "work.feature"
    WORK_EDIT_ANY = "work.edit_any"
    WORK_DELETE_ANY = "work.delete_any"
    COMMENT_MODERATE = "comment.moderate"
    MEDIA_MANAGE = "media.manage"
    TAXONOMY_MANAGE = "taxonomy.manage"
    USER_VIEW = "user.view"
    USER_SUSPEND = "user.suspend"
    ROLE_ASSIGN = "role.assign"
    ROLE_ASSIGN_ADMIN = "role.assign_admin"
    SETTINGS_MANAGE = "settings.manage"
    ANNOUNCE = "announce"
    AUDIT_VIEW = "audit.view"
    ANALYTICS_VIEW = "analytics.view"
    JOBS_MANAGE = "jobs.manage"
    # Given to no role below the highest: a copy of the database holds every person's data.
    BACKUPS_MANAGE = "backups.manage"
    ECONOMY_MANAGE = "economy.manage"
    EVENT_MANAGE_ANY = "event.manage_any"
    HONOURS_MANAGE = "honours.manage"
    CONTEST_OFFICIAL = "contest.official"
    ORGANIZERS_MANAGE = "organizers.manage"  # who may organise and judge contests
    COMPLAINT_REVIEW = "complaint.review"
    SUGGESTION_REVIEW = "suggestion.review"
    SUPPORT_MANAGE = "support.manage"  # the "Підтримати" page
    SOCIALS_MANAGE = "socials.manage"  # the links on "Де нас шукати"
    DECOR_MANAGE = "decor.manage"  # seasonal decorations of the site


P = Permission
_MODERATOR = {P.COMMENT_MODERATE, P.USER_VIEW, P.COMPLAINT_REVIEW}
_EDITOR = {
    P.WORK_REVIEW,
    P.WORK_PUBLISH,
    P.WORK_FEATURE,
    P.WORK_EDIT_ANY,
    P.TAXONOMY_MANAGE,
    P.COMPLAINT_REVIEW,  # complaints about works are theirs to act on
}
_ADMINISTRATOR = (
    _MODERATOR
    | _EDITOR
    | {
        P.WORK_DELETE_ANY,
        P.MEDIA_MANAGE,
        P.USER_SUSPEND,
        P.ROLE_ASSIGN,
        P.ANNOUNCE,
        P.AUDIT_VIEW,
        P.ANALYTICS_VIEW,
        P.JOBS_MANAGE,
        P.ECONOMY_MANAGE,
        P.EVENT_MANAGE_ANY,
        P.HONOURS_MANAGE,
        P.CONTEST_OFFICIAL,
        P.ORGANIZERS_MANAGE,
        P.SUGGESTION_REVIEW,
        P.SUPPORT_MANAGE,
        P.SOCIALS_MANAGE,
        P.DECOR_MANAGE,
    }
)

ROLE_PERMISSIONS: dict[Role, frozenset[Permission]] = {
    Role.READER: frozenset(),
    Role.AUTHOR: frozenset({P.WORK_CREATE}),
    Role.MODERATOR: frozenset(_MODERATOR),
    Role.EDITOR: frozenset(_EDITOR),
    Role.ADMINISTRATOR: frozenset(_ADMINISTRATOR),
    Role.SUPER_ADMINISTRATOR: frozenset(Permission),
}

# Whoever manages accounts must outrank the account. Moderators and editors are peers.
RANK = {
    Role.READER: 0,
    Role.AUTHOR: 1,
    Role.MODERATOR: 2,
    Role.EDITOR: 2,
    Role.ADMINISTRATOR: 3,
    Role.SUPER_ADMINISTRATOR: 4,
}
# Granting or taking away these needs `role.assign_admin`.
ADMIN_ROLES = frozenset({Role.ADMINISTRATOR, Role.SUPER_ADMINISTRATOR})


def permissions_for(roles: Iterable[str]) -> frozenset[Permission]:
    found: set[Permission] = set()
    for role in roles:
        if role in Role.__members__.values():
            found |= ROLE_PERMISSIONS[Role(role)]
    return frozenset(found)


def roles_with(permission: Permission) -> list[Role]:
    """Who is to be told that something waits for this permission."""
    return [role for role, granted in ROLE_PERMISSIONS.items() if permission in granted]


def rank(roles: Iterable[str]) -> int:
    return max((RANK[Role(r)] for r in roles if r in Role.__members__.values()), default=0)


def require(granted: frozenset[Permission], *needed: Permission) -> None:
    """Every privileged service operation starts here, whichever route or worker called it."""
    if not granted.issuperset(needed):
        raise Forbidden()


# One account. The repository loads the role rows and the profile together with the account.


def roles_of(user: User) -> list[Role]:
    return sorted(Role(row.role) for row in user.role_rows if row.role in Role.__members__.values())


def permissions_of(user: User) -> frozenset[Permission]:
    return permissions_for(roles_of(user))


def rank_of(user: User) -> int:
    return rank(roles_of(user))


def standing_of(profile: Profile) -> AuthorStanding:
    """What the publishing rules need to know about an author."""
    right = PublishingRight(profile.publishing_right) if profile.publishing_right else None
    return AuthorStanding(right=right, restricted=profile.publishing_restricted)
