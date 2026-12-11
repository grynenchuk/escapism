"""Profiles, and the administration of users."""

import re
import uuid

from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.domain.enums import UserStatus
from app.domain.permissions import ADMIN_ROLES, Permission, Role, rank
from app.models import User, UserRole
from app.repositories.users import UserRepository
from app.repositories.works import WorkRepository
from app.services import audit, media
from app.services.access import require

# Same shape as legacy share links.
_SLUG = re.compile(r"[a-z0-9][a-z0-9_-]{2,39}")


def update_profile(db: Session, user: User, changes: dict) -> User:
    profile = user.profile
    if "slug" in changes and changes["slug"] != profile.slug:
        slug = changes["slug"].strip().lower()
        if not _SLUG.fullmatch(slug):
            raise Invalid("Адреса: 3-40 латинських літер, цифр, дефісів або підкреслень.", "bad_slug")
        if UserRepository(db).slug_taken(slug, except_user=user.id):
            raise Conflict("Ця адреса вже зайнята.", "slug_taken")
        changes["slug"] = slug
    if "directions" in changes:
        known = {d.id for d in WorkRepository(db).directions()}
        changes["directions"] = [d for d in dict.fromkeys(changes["directions"]) if d in known]
    if "photo_id" in changes and changes["photo_id"] != profile.photo_id:
        changes["photo_id"] = media.usable(db, user, changes["photo_id"])
    if "email_notifications" in changes:
        user.email_notifications = changes.pop("email_notifications")
    for field, value in changes.items():
        setattr(profile, field, value)
    if profile.is_public and Role.AUTHOR not in user.roles:
        # Legacy rule: whoever opens a public profile may publish.
        user.role_rows.append(UserRole(role=Role.AUTHOR))
    db.commit()
    db.refresh(user)
    return user


def get_user(db: Session, actor: User, user_id: uuid.UUID) -> User:
    require(actor, Permission.USER_VIEW)
    user = UserRepository(db).get(user_id)
    if user is None:
        raise NotFound("Користувача не знайдено.")
    return user


def _outranked(actor: User, target: User) -> None:
    if target.id == actor.id:
        raise Forbidden("Це твій власний обліковий запис: попроси іншого адміністратора.", "self")
    if target.rank >= actor.rank and Role.SUPER_ADMINISTRATOR not in actor.roles:
        raise Forbidden("Не можна змінювати користувача з таким самим або вищим рівнем доступу.", "rank")


def suspend(db: Session, actor: User, user_id: uuid.UUID, reason: str) -> User:
    require(actor, Permission.USER_SUSPEND)
    user = get_user(db, actor, user_id)
    _outranked(actor, user)
    if user.status == UserStatus.SUSPENDED:
        raise Conflict("Обліковий запис уже призупинено.")
    user.status, user.suspended_reason = UserStatus.SUSPENDED, reason
    UserRepository(db).delete_sessions(user.id)
    audit.record(db, actor, "user.suspend", "user", user.id, user.profile.alias, reason=reason)
    db.commit()
    return user


def restore(db: Session, actor: User, user_id: uuid.UUID) -> User:
    require(actor, Permission.USER_SUSPEND)
    user = get_user(db, actor, user_id)
    _outranked(actor, user)
    if user.status == UserStatus.ACTIVE:
        raise Conflict("Обліковий запис уже активний.")
    user.status, user.suspended_reason = UserStatus.ACTIVE, None
    audit.record(db, actor, "user.restore", "user", user.id, user.profile.alias)
    db.commit()
    return user


def set_roles(db: Session, actor: User, user_id: uuid.UUID, roles: set[Role]) -> User:
    require(actor, Permission.ROLE_ASSIGN)
    user = get_user(db, actor, user_id)
    _outranked(actor, user)
    current, wanted = {Role(r) for r in user.roles}, roles | {Role.READER}
    if (current ^ wanted) & ADMIN_ROLES:
        require(actor, Permission.ROLE_ASSIGN_ADMIN)
    if rank(wanted) > actor.rank:
        raise Forbidden()
    if Role.SUPER_ADMINISTRATOR in current - wanted:
        assert_not_last_super(db)
    if current != wanted:
        replace_roles(user, wanted, actor.id)
        audit.record(
            db, actor, "user.roles", "user", user.id, user.profile.alias,
            **{"from": sorted(current), "to": sorted(wanted)},
        )  # fmt: skip
        db.commit()
    return user


def replace_roles(user: User, wanted: set[Role], granted_by: uuid.UUID | None) -> None:
    kept = [r for r in user.role_rows if r.role in wanted]
    have = {r.role for r in kept}
    user.role_rows = kept + [UserRole(role=r, granted_by=granted_by) for r in sorted(wanted) if r not in have]


def assert_not_last_super(db: Session) -> None:
    if UserRepository(db).count_with_role(Role.SUPER_ADMINISTRATOR) <= 1:
        raise Conflict("Має лишитися щонайменше один головний адміністратор.", "last_super")
