"""The role table, written out in full. Widening or narrowing any role must change this file too."""

import pytest

from app.core.errors import Forbidden
from app.modules.users.models import Role
from app.modules.users.permissions import ROLE_PERMISSIONS, Permission, permissions_for, rank, require

EXPECTED = {
    Role.READER: set(),
    Role.AUTHOR: {"work.create"},
    Role.MODERATOR: {"comment.moderate", "user.view", "complaint.review"},
    Role.EDITOR: {
        "work.review",
        "work.publish",
        "work.feature",
        "work.edit_any",
        "taxonomy.manage",
        "complaint.review",
    },
    Role.ADMINISTRATOR: {
        "comment.moderate",
        "user.view",
        "work.review",
        "work.publish",
        "work.feature",
        "work.edit_any",
        "taxonomy.manage",
        "work.delete_any",
        "media.manage",
        "user.suspend",
        "role.assign",
        "announce",
        "audit.view",
        "analytics.view",
        "jobs.manage",
        "economy.manage",
        "contest.official",
        "organizers.manage",
        "event.manage_any",
        "honours.manage",
        "complaint.review",
        "suggestion.review",
        "support.manage",
        "socials.manage",
        "decor.manage",
    },
    Role.SUPER_ADMINISTRATOR: {p.value for p in Permission},
}


@pytest.mark.parametrize("role", list(Role))
def test_each_role_has_exactly_its_permissions(role: Role) -> None:
    assert {p.value for p in ROLE_PERMISSIONS[role]} == EXPECTED[role]


def test_only_super_administrators_appoint_administrators_or_change_settings() -> None:
    for role in Role:
        has = ROLE_PERMISSIONS[role]
        is_super = role is Role.SUPER_ADMINISTRATOR
        assert (Permission.ROLE_ASSIGN_ADMIN in has) is is_super
        assert (Permission.SETTINGS_MANAGE in has) is is_super


def test_roles_combine_and_unknown_names_grant_nothing() -> None:
    combined = permissions_for(["author", "moderator", "no_such_role"])
    assert combined == ROLE_PERMISSIONS[Role.AUTHOR] | ROLE_PERMISSIONS[Role.MODERATOR]
    assert permissions_for(["no_such_role"]) == frozenset()


def test_rank_is_that_of_the_highest_role() -> None:
    assert rank([]) == 0
    assert rank(["reader", "author"]) == 1
    assert rank(["moderator"]) == rank(["editor"]) == 2
    assert rank(["editor", "administrator"]) == 3
    assert rank(["super_administrator", "reader"]) == 4


def test_require_needs_every_permission() -> None:
    granted = ROLE_PERMISSIONS[Role.MODERATOR]
    require(granted, Permission.USER_VIEW)
    with pytest.raises(Forbidden):
        require(granted, Permission.USER_VIEW, Permission.USER_SUSPEND)
