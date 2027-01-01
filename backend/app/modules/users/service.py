"""Accounts and profiles, and their administration. Signing in lives in app/modules/auth.

Reads and writes through `UserRepository` only. Other modules change an account through the functions here.
"""

import re
import uuid
from collections.abc import Sequence
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import slugify
from app.modules.analytics.tracking import KYIV
from app.modules.audit import service as audit
from app.modules.contests import participation as contests
from app.modules.media import service as media_service
from app.modules.media.models import MediaPurpose
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users.appearance import is_premium
from app.modules.users.links import web_link
from app.modules.users.models import LegalDocument, Profile, Role, User, UserStatus
from app.modules.users.permissions import (
    ADMIN_ROLES,
    Permission,
    permissions_of,
    rank,
    rank_of,
    require,
    roles_of,
    roles_with,
)
from app.modules.users.repository import UserRepository, seen_lately

_ROLE_NAMES = {
    Role.READER: "читач",
    Role.AUTHOR: "автор",
    Role.MODERATOR: "модератор",
    Role.EDITOR: "редактор",
    Role.ADMINISTRATOR: "адміністратор",
    Role.SUPER_ADMINISTRATOR: "головний адміністратор",
}
# The version of the terms and privacy policy a new account accepts.
# The same as in app/modules/seo/legal.json, which holds the text.
LEGAL_VERSION = "2026-12-27"
# Same shape as legacy share links.
# Sparks for walking through the site to the end.
TOUR_REWARD = 50

SLUG = re.compile(r"[a-z0-9][a-z0-9_-]{2,39}")


class EmailTaken(Conflict):
    def __init__(self) -> None:
        super().__init__("Ця адреса вже зареєстрована. Увійди або віднови пароль.", "email_taken")


# Finding accounts


async def get(session: AsyncSession, user_id: uuid.UUID) -> User | None:
    return await UserRepository(session).get(user_id)


async def profiles(session: AsyncSession, user_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, Profile]:
    return await UserRepository(session).profiles(user_ids)


async def lock_profile(session: AsyncSession, user_id: uuid.UUID) -> Profile:
    return await UserRepository(session).lock_profile(user_id)


async def by_email(session: AsyncSession, email: str) -> User | None:
    return await UserRepository(session).by_email(email)


async def by_google_sub(session: AsyncSession, sub: str) -> User | None:
    return await UserRepository(session).by_google_sub(sub)


def is_active(user: User) -> bool:
    return user.status == UserStatus.ACTIVE


def is_suspended(user: User) -> bool:
    return user.status == UserStatus.SUSPENDED


# Creating and signing in


async def create(
    session: AsyncSession,
    email: str,
    alias: str,
    *,
    password_hash: str | None = None,
    google_sub: str | None = None,
    verified: bool = False,
) -> User:
    """A new reader with a private profile, who has accepted the current terms. The caller commits."""
    alias = alias.strip()[:60] or "Читач"
    repository = UserRepository(session)
    slug = await _unique_slug(repository, alias)
    try:
        user = await repository.create(
            email=email.strip(),
            alias=alias,
            slug=slug,
            role=Role.READER,
            password_hash=password_hash,
            google_sub=google_sub,
            email_verified_at=datetime.now(UTC) if verified else None,
        )
    except IntegrityError as error:
        # Someone else took the address or the slug between the check and the insert.
        raise _taken(error) from error
    await repository.add_consents(user.id, LegalDocument, LEGAL_VERSION)
    return user


def open_profile(session: AsyncSession, user: User) -> None:
    """Legacy rule: whoever opens a public profile becomes an author. The caller commits."""
    user.profile.is_public = True
    roles = roles_of(user)
    if Role.AUTHOR not in roles:
        UserRepository(session).set_roles(user, [*roles, Role.AUTHOR], None)


def sign_in(session: AsyncSession, user: User) -> None:
    """Checks that the account may sign in. Signing in brings back a deactivated account."""
    if is_suspended(user):
        raise Forbidden("Обліковий запис призупинено. Напиши нам, якщо вважаєш це помилкою.", "suspended")
    if user.status == UserStatus.DEACTIVATED:
        _set_status(user, UserStatus.ACTIVE, None)
        audit.record(session, user, "user.reactivate", "user", user.id, user.profile.alias)
    user.last_seen_at = datetime.now(UTC)


# Activity is noted when the sign-in is renewed, once in the life of an access token (15 minutes).
ONLINE_WINDOW = timedelta(minutes=20)


async def online(session: AsyncSession) -> int:
    now = datetime.now(UTC)
    return await UserRepository(session).online(now - ONLINE_WINDOW, now)


async def is_online(session: AsyncSession, user_id: uuid.UUID) -> bool:
    now = datetime.now(UTC)
    return await UserRepository(session).is_online(user_id, now - ONLINE_WINDOW, now)


async def online_among(session: AsyncSession, ids: list[uuid.UUID]) -> set[uuid.UUID]:
    now = datetime.now(UTC)
    return await UserRepository(session).online_among(ids, now - ONLINE_WINDOW, now)


def online_filter() -> tuple[ColumnElement[bool], ...]:
    """For a query over users and their profiles that wants only those online."""
    now = datetime.now(UTC)
    return seen_lately(now - ONLINE_WINDOW, now)


async def touch(session: AsyncSession, user_id: uuid.UUID) -> None:
    await UserRepository(session).touch(user_id)


def confirm_email(user: User) -> None:
    user.email_verified_at = user.email_verified_at or datetime.now(UTC)


def set_password_hash(user: User, password_hash: str | None) -> None:
    user.password_hash = password_hash


def link_google(user: User, sub: str) -> None:
    """Google has confirmed the address, so the account's address is confirmed too."""
    user.google_sub = sub
    confirm_email(user)


# The owner


async def end_tour(session: AsyncSession, user: User, finished: bool) -> User:
    if finished:
        # Imported here: the wallet needs this module.
        from app.modules.wallet import service as wallet
        from app.modules.wallet.models import TransactionKind

        await wallet.apply(
            session, user.id, TOUR_REWARD, TransactionKind.REWARD, "tour", "tour", "Знайомство з Escapism"
        )
    user.profile.toured_at = user.profile.toured_at or datetime.now(UTC)
    await session.commit()
    return user


async def update_profile(
    session: AsyncSession,
    user: User,
    alias: str | None,
    slug: str | None,
    is_public: bool | None,
    bio: str | None = None,
    editorial_ok: bool | None = None,
    hide_online: bool | None = None,
    social_url: str | None = None,
) -> User:
    profile, repository = user.profile, UserRepository(session)
    if hide_online is not None:
        if hide_online and not is_premium(profile.premium_until):
            raise Forbidden("Приховувати себе можна з Premium.", "premium_required")
        profile.hide_online = hide_online
    if editorial_ok is not None:
        profile.editorial_ok = editorial_ok
    if bio is not None:
        profile.bio = bio.strip()
    if social_url is not None:
        link = web_link(social_url)
        if link is None:
            raise Invalid("Це не схоже на веб-адресу. Приклад: https://t.me/імʼя", "bad_social_url")
        profile.social_url = link
    if alias is not None:
        if not alias.strip():
            raise Invalid("Псевдонім не може бути порожнім.", "bad_alias")
        profile.alias = alias.strip()
    if slug is not None and slug != profile.slug:
        slug = slug.strip().lower()
        if not SLUG.fullmatch(slug):
            raise Invalid("Адреса: 3-40 латинських літер, цифр, дефісів або підкреслень.", "bad_slug")
        if await repository.slug_taken(slug, except_user=user.id):
            raise Conflict("Ця адреса вже зайнята.", "slug_taken")
        profile.slug = slug
    if is_public is not None:
        profile.is_public = is_public
    if profile.is_public:
        open_profile(session, user)
    try:
        await session.commit()
    except IntegrityError as error:
        raise _taken(error) from error
    return user


async def set_photo(session: AsyncSession, user: User, declared: str, data: bytes) -> User:
    """Replaces the person's picture."""
    media = await media_service.store(session, user.id, MediaPurpose.PROFILE_PHOTO, declared, data)
    await _replace_photo(session, user.profile, media.id)
    await session.commit()
    return user


async def remove_photo(session: AsyncSession, user: User) -> User:
    await _replace_photo(session, user.profile, None)
    await session.commit()
    return user


async def _replace_photo(session: AsyncSession, profile: Profile, media_id: uuid.UUID | None) -> None:
    old = profile.photo_id
    profile.photo_id = media_id
    kept = {slot: value for slot, value in (profile.appearance or {}).items() if slot != "photo"}
    profile.appearance = {**kept, "photo": str(media_id)} if media_id else kept
    await session.flush()
    if old is not None:
        await media_service.discard(session, await media_service.find(session, [old]))


async def _shows_photo(session: AsyncSession, viewer: User | None, media_id: uuid.UUID) -> bool:
    """A picture stands next to the name wherever the name does, so whoever sees one sees the other."""
    return await UserRepository(session).is_photo(media_id)


media_service.register_reader(MediaPurpose.PROFILE_PHOTO, _shows_photo)


async def deactivate(session: AsyncSession, user: User) -> None:
    """The owner steps away. The profile disappears; signing in again brings the account back."""
    _set_status(user, UserStatus.DEACTIVATED, None)
    audit.record(session, user, "user.deactivate", "user", user.id, user.profile.alias)
    await session.commit()


async def delete(session: AsyncSession, user: User, confirmation: str) -> None:
    """Removes the account and everything it owns. Audit entries stay."""
    if confirmation.strip().lower() != user.email.lower():
        raise Invalid("Адреса не збігається.", "bad_confirmation")
    repository = UserRepository(session)
    if Role.SUPER_ADMINISTRATOR in roles_of(user):
        await _assert_not_last_super(repository)
    audit.record(session, user, "user.delete_self", "user", user.id, user.profile.alias)
    await contests.account_deleted(session, user.id)
    await session.flush()
    await repository.delete(user)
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
    *,
    created_from: date | None = None,
    created_to: date | None = None,
    active_days: int | None = None,
    has_works: bool | None = None,
) -> tuple[Sequence[User], int]:
    require(permissions_of(actor), Permission.USER_VIEW)
    return await UserRepository(session).search(
        text,
        role,
        status,
        sort,
        limit,
        offset,
        created_since=datetime.combine(created_from, time.min, KYIV) if created_from else None,
        created_before=datetime.combine(created_to + timedelta(days=1), time.min, KYIV)
        if created_to
        else None,
        seen_since=datetime.now(UTC) - timedelta(days=active_days) if active_days else None,
        has_works=has_works,
    )


async def ids_with(session: AsyncSession, permission: Permission) -> list[uuid.UUID]:
    """Everyone active whom a role gives this permission."""
    return await UserRepository(session).ids_with_roles(roles_with(permission))


async def published_counts(session: AsyncSession, found: Sequence[User]) -> dict[uuid.UUID, int]:
    return await UserRepository(session).published_counts([user.id for user in found])


async def restrict_publishing(
    session: AsyncSession, actor: User, user_id: uuid.UUID, reason: str | None
) -> User:
    """With a reason, the author may not publish or change what is published; without one, may again."""
    require(permissions_of(actor), Permission.USER_SUSPEND)
    user = await _target(UserRepository(session), actor, user_id)
    profile, restrict = user.profile, reason is not None
    if profile.publishing_restricted == restrict:
        message = "Публікування вже обмежено." if restrict else "Публікування не обмежено."
        raise Conflict(message, "already_restricted" if restrict else "not_restricted")
    profile.publishing_restricted, profile.publishing_restriction_reason = restrict, reason
    action = "user.publishing_restrict" if restrict else "user.publishing_allow"
    details = {"reason": reason} if reason else {}
    audit.record(session, actor, action, "user", user.id, profile.alias, **details)
    await notify(
        session,
        [user.id],
        None,
        NotificationKind.MODERATION if restrict else NotificationKind.MODERATION_LIFTED,
        group=f"publishing:{user.id}",
        subject="Публікування тимчасово обмежено" if restrict else "Обмеження на публікування знято",
        note=reason or "",
        link="/account",
    )
    await session.commit()
    return user


async def get_for(session: AsyncSession, actor: User, user_id: uuid.UUID) -> User:
    require(permissions_of(actor), Permission.USER_VIEW)
    user = await UserRepository(session).get(user_id)
    if user is None:
        raise NotFound("Користувача не знайдено.")
    return user


async def suspend(session: AsyncSession, actor: User, user_id: uuid.UUID, reason: str) -> User:
    require(permissions_of(actor), Permission.USER_SUSPEND)
    user = await _target(UserRepository(session), actor, user_id)
    if is_suspended(user):
        raise Conflict("Обліковий запис уже призупинено.", "already_suspended")
    _set_status(user, UserStatus.SUSPENDED, reason)
    audit.record(session, actor, "user.suspend", "user", user.id, user.profile.alias, reason=reason)
    await session.commit()
    return user


async def restore(session: AsyncSession, actor: User, user_id: uuid.UUID) -> User:
    require(permissions_of(actor), Permission.USER_SUSPEND)
    user = await _target(UserRepository(session), actor, user_id)
    if not is_suspended(user):
        raise Conflict("Обліковий запис не призупинено.", "not_suspended")
    _set_status(user, UserStatus.ACTIVE, None)
    audit.record(session, actor, "user.restore", "user", user.id, user.profile.alias)
    await session.commit()
    return user


async def set_roles(session: AsyncSession, actor: User, user_id: uuid.UUID, roles: set[Role]) -> User:
    """Everyone keeps the reader role. Administrator roles need their own permission."""
    granted = permissions_of(actor)
    require(granted, Permission.ROLE_ASSIGN)
    repository = UserRepository(session)
    user = await _target(repository, actor, user_id)
    current, wanted = set(roles_of(user)), roles | {Role.READER}
    if (current ^ wanted) & ADMIN_ROLES:
        require(granted, Permission.ROLE_ASSIGN_ADMIN)
    if rank(wanted) > rank_of(actor):
        raise Forbidden("Не можна надати роль, вищу за власну.", "rank")
    if Role.SUPER_ADMINISTRATOR in current - wanted:
        await _assert_not_last_super(repository)
    if current != wanted:
        repository.set_roles(user, wanted, actor.id)
        details = {"from": sorted(current), "to": sorted(wanted)}
        audit.record(session, actor, "user.roles", "user", user.id, user.profile.alias, **details)
        names = [_ROLE_NAMES[role] for role in sorted(wanted - {Role.READER})] or [_ROLE_NAMES[Role.READER]]
        await notify(
            session,
            [user.id],
            None,
            NotificationKind.ROLE_CHANGED,
            group=f"roles:{user.id}",
            subject=f"тепер твої ролі — {', '.join(names)}",
            link="/account",
        )
        await session.commit()
    return user


async def grant_super(session: AsyncSession, email: str) -> User:
    """For the command line: the first super administrator has nobody to appoint them."""
    repository = UserRepository(session)
    user = await repository.by_email(email)
    if user is None:
        raise NotFound("Користувача з такою адресою немає.")
    roles = roles_of(user)
    if Role.SUPER_ADMINISTRATOR not in roles:
        wanted = sorted({*roles, Role.SUPER_ADMINISTRATOR})
        repository.set_roles(user, wanted, None)
        audit.record(session, None, "user.roles", "user", user.id, user.profile.alias, to=wanted)
        await session.commit()
    return user


# Helpers


async def provision(session: AsyncSession, user: User, slug: str, roles: set[Role], *, public: bool) -> None:
    """For the operator's commands: an active, confirmed account with exactly these roles."""
    confirm_email(user)
    if user.status != UserStatus.ACTIVE:
        _set_status(user, UserStatus.ACTIVE, None)
    user.profile.slug, user.profile.is_public = slug, public
    current = set(roles_of(user))
    if current != roles:
        UserRepository(session).set_roles(user, roles, None)
        details = {"from": sorted(current), "to": sorted(roles)}
        audit.record(session, None, "user.roles", "user", user.id, user.profile.alias, **details)
    await session.commit()


def _taken(error: IntegrityError) -> Exception:
    """The answer for a unique value that two requests claimed at once. Anything else stays a failure."""
    constraint = getattr(getattr(error.orig, "diag", None), "constraint_name", None)
    if constraint == "uq_users_email_lower":
        return EmailTaken()
    if constraint == "uq_profiles_slug":
        return Conflict("Ця адреса вже зайнята. Спробуй ще раз.", "slug_taken")
    return error


async def _unique_slug(repository: UserRepository, alias: str) -> str:
    base = slugify(alias, "avtor", limit=80)
    slug, number = base, 2
    while await repository.slug_taken(slug):
        slug, number = f"{base}-{number}", number + 1
    return slug


async def moderated(session: AsyncSession, actor: User, user_id: uuid.UUID) -> User:
    """An account a moderator may act on: not their own, and below them in rank."""
    return await _target(UserRepository(session), actor, user_id)


async def _target(repository: UserRepository, actor: User, user_id: uuid.UUID) -> User:
    """The account an administrator acts on: never their own, never one of equal or higher rank."""
    if user_id == actor.id:
        raise Forbidden("Це твій власний обліковий запис: попроси іншого адміністратора.", "self")
    user = await repository.get(user_id, lock=True)
    if user is None:
        raise NotFound("Користувача не знайдено.")
    if rank_of(user) >= rank_of(actor) and Role.SUPER_ADMINISTRATOR not in roles_of(actor):
        raise Forbidden("Не можна змінювати користувача з таким самим або вищим рівнем доступу.", "rank")
    return user


def _set_status(user: User, status: UserStatus, reason: str | None) -> None:
    user.status, user.status_reason, user.status_changed_at = status, reason, datetime.now(UTC)


async def _assert_not_last_super(repository: UserRepository) -> None:
    if await repository.count_with_role_locked(Role.SUPER_ADMINISTRATOR) <= 1:
        raise Conflict("Має лишитися щонайменше один головний адміністратор.", "last_super")
