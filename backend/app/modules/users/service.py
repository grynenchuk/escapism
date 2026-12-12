"""Accounts and profiles, and their administration. Signing in lives in app/modules/auth."""

import re
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import slugify
from app.modules.audit import service as audit
from app.modules.publications.publishing import AuthorStanding, PublishingRight
from app.modules.users.models import LegalConsent, Profile, User, UserRole, UserStatus
from app.modules.users.permissions import ADMIN_ROLES, Permission, Role, rank, require
from app.modules.users.repository import UserRepository

# The version of the terms and privacy policy a new account accepts.
LEGAL_VERSION = "2026-11-03"
# Same shape as legacy share links.
SLUG = re.compile(r"[a-z0-9][a-z0-9_-]{2,39}")


async def unique_slug(session: AsyncSession, alias: str) -> str:
    users, base = UserRepository(session), slugify(alias, "avtor", limit=80)
    slug, number = base, 2
    while await users.slug_taken(slug):
        slug, number = f"{base}-{number}", number + 1
    return slug


async def create(
    session: AsyncSession,
    email: str,
    alias: str,
    *,
    password_hash: str | None = None,
    google_sub: str | None = None,
    verified: bool = False,
) -> User:
    """A new reader with a private profile. The caller commits."""
    alias = alias.strip()[:60] or "Читач"
    user = User(
        id=uuid.uuid4(),
        email=email.strip(),
        password_hash=password_hash,
        google_sub=google_sub,
        email_verified_at=datetime.now(UTC) if verified else None,
    )
    user.profile = Profile(alias=alias, slug=await unique_slug(session, alias))
    user.role_rows = [UserRole(role=Role.READER)]
    UserRepository(session).add(user)
    await session.flush()  # consents have no relationship to order them after the user
    for document in ("terms", "privacy"):
        session.add(LegalConsent(user_id=user.id, document=document, version=LEGAL_VERSION))
    await session.flush()
    return user


async def get(session: AsyncSession, user_id: uuid.UUID) -> User | None:
    return await UserRepository(session).get(user_id)


async def by_email(session: AsyncSession, email: str) -> User | None:
    return await UserRepository(session).by_email(email)


async def by_google_sub(session: AsyncSession, sub: str) -> User | None:
    return await UserRepository(session).by_google_sub(sub)


async def touch(session: AsyncSession, user_id: uuid.UUID) -> None:
    await UserRepository(session).touch(user_id)


def standing(profile: Profile) -> AuthorStanding:
    right = PublishingRight(profile.publishing_right) if profile.publishing_right else None
    return AuthorStanding(right=right, restricted=profile.publishing_restricted)


# The owner


async def update_profile(
    session: AsyncSession, user: User, alias: str | None, slug: str | None, is_public: bool | None
) -> User:
    profile = user.profile
    if alias is not None:
        if not alias.strip():
            raise Invalid("Псевдонім не може бути порожнім.", "bad_alias")
        profile.alias = alias.strip()
    if slug is not None and slug != profile.slug:
        slug = slug.strip().lower()
        if not SLUG.fullmatch(slug):
            raise Invalid("Адреса: 3-40 латинських літер, цифр, дефісів або підкреслень.", "bad_slug")
        if await UserRepository(session).slug_taken(slug, except_user=user.id):
            raise Conflict("Ця адреса вже зайнята.", "slug_taken")
        profile.slug = slug
    if is_public is not None:
        profile.is_public = is_public
    if profile.is_public and Role.AUTHOR not in user.roles:
        # Legacy rule: whoever opens a public profile becomes an author.
        user.role_rows.append(UserRole(role=Role.AUTHOR))
    await session.commit()
    return user


async def deactivate(session: AsyncSession, user: User) -> None:
    """The owner steps away. The profile disappears; signing in again brings the account back."""
    _set_status(user, UserStatus.DEACTIVATED, None)
    audit.record(session, user, "user.deactivate", "user", user.id, user.profile.alias)
    await session.commit()


def reactivate_on_sign_in(session: AsyncSession, user: User) -> None:
    if user.status == UserStatus.DEACTIVATED:
        _set_status(user, UserStatus.ACTIVE, None)
        audit.record(session, user, "user.reactivate", "user", user.id, user.profile.alias)


async def delete(session: AsyncSession, user: User, confirmation: str) -> None:
    """Removes the account and everything it owns. Audit entries stay."""
    if confirmation.strip().lower() != user.email.lower():
        raise Invalid("Адреса не збігається.", "bad_confirmation")
    if Role.SUPER_ADMINISTRATOR in user.roles:
        await _assert_not_last_super(session)
    audit.record(session, user, "user.delete_self", "user", user.id, user.profile.alias)
    await session.delete(user)
    await session.commit()


# Administration


async def find(
    session: AsyncSession,
    actor: User,
    text: str,
    role: str | None,
    status: str | None,
    sort: str,
    limit: int,
    offset: int,
) -> tuple[Sequence[User], int]:
    require(actor.permissions, Permission.USER_VIEW)
    return await UserRepository(session).search(text, role, status, sort, limit, offset)


async def get_for(session: AsyncSession, actor: User, user_id: uuid.UUID) -> User:
    require(actor.permissions, Permission.USER_VIEW)
    user = await UserRepository(session).get(user_id)
    if user is None:
        raise NotFound("Користувача не знайдено.")
    return user


async def suspend(session: AsyncSession, actor: User, user_id: uuid.UUID, reason: str) -> User:
    require(actor.permissions, Permission.USER_SUSPEND)
    user = await _target(session, actor, user_id)
    if user.status == UserStatus.SUSPENDED:
        raise Conflict("Обліковий запис уже призупинено.", "already_suspended")
    _set_status(user, UserStatus.SUSPENDED, reason)
    audit.record(session, actor, "user.suspend", "user", user.id, user.profile.alias, reason=reason)
    await session.commit()
    return user


async def restore(session: AsyncSession, actor: User, user_id: uuid.UUID) -> User:
    require(actor.permissions, Permission.USER_SUSPEND)
    user = await _target(session, actor, user_id)
    if user.status != UserStatus.SUSPENDED:
        raise Conflict("Обліковий запис не призупинено.", "not_suspended")
    _set_status(user, UserStatus.ACTIVE, None)
    audit.record(session, actor, "user.restore", "user", user.id, user.profile.alias)
    await session.commit()
    return user


async def set_roles(session: AsyncSession, actor: User, user_id: uuid.UUID, roles: set[Role]) -> User:
    require(actor.permissions, Permission.ROLE_ASSIGN)
    user = await _target(session, actor, user_id)
    current, wanted = {Role(r) for r in user.roles}, roles | {Role.READER}
    if (current ^ wanted) & ADMIN_ROLES:
        require(actor.permissions, Permission.ROLE_ASSIGN_ADMIN)
    if rank(wanted) > actor.rank:
        raise Forbidden("Не можна надати роль, вищу за власну.", "rank")
    if Role.SUPER_ADMINISTRATOR in current - wanted:
        await _assert_not_last_super(session)
    if current != wanted:
        _replace_roles(user, wanted, actor.id)
        details = {"from": sorted(current), "to": sorted(wanted)}
        audit.record(session, actor, "user.roles", "user", user.id, user.profile.alias, **details)
        await session.commit()
    return user


async def grant_super(session: AsyncSession, email: str) -> User:
    """For the command line: the first super administrator has nobody to appoint them."""
    user = await UserRepository(session).by_email(email)
    if user is None:
        raise NotFound("Користувача з такою адресою немає.")
    if Role.SUPER_ADMINISTRATOR not in user.roles:
        _replace_roles(user, {Role(r) for r in user.roles} | {Role.SUPER_ADMINISTRATOR}, None)
        audit.record(session, None, "user.roles", "user", user.id, user.profile.alias, to=user.roles)
        await session.commit()
    return user


async def _target(session: AsyncSession, actor: User, user_id: uuid.UUID) -> User:
    if user_id == actor.id:
        raise Forbidden("Це твій власний обліковий запис: попроси іншого адміністратора.", "self")
    user = await UserRepository(session).get(user_id, lock=True)
    if user is None:
        raise NotFound("Користувача не знайдено.")
    if user.rank >= actor.rank and Role.SUPER_ADMINISTRATOR not in actor.roles:
        raise Forbidden("Не можна змінювати користувача з таким самим або вищим рівнем доступу.", "rank")
    return user


def _set_status(user: User, status: UserStatus, reason: str | None) -> None:
    user.status, user.status_reason, user.status_changed_at = status, reason, datetime.now(UTC)


def _replace_roles(user: User, wanted: set[Role], granted_by: uuid.UUID | None) -> None:
    kept = [row for row in user.role_rows if row.role in wanted]
    have = {row.role for row in kept}
    user.role_rows = kept + [
        UserRole(role=role, granted_by=granted_by) for role in sorted(wanted) if role not in have
    ]


async def _assert_not_last_super(session: AsyncSession) -> None:
    if await UserRepository(session).count_with_role(Role.SUPER_ADMINISTRATOR) <= 1:
        raise Conflict("Має лишитися щонайменше один головний адміністратор.", "last_super")
