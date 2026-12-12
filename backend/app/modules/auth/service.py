"""Signing in and out, sessions, one-time links and passwords.

A session has two tokens. The access token is signed, lives fifteen minutes and names its session; the
session and its account are still checked on every request, so revoking or suspending applies at once. The
refresh token is random, lives thirty days and is replaced on every use. Presenting a replaced refresh token
means either two tabs refreshed at the same moment (allowed for a few seconds) or the token was stolen, and
then the session ends.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import Settings
from app.core.errors import AppError, Forbidden, Invalid, NotAuthenticated
from app.infrastructure.email import Letter, send
from app.modules.audit import service as audit
from app.modules.auth.google import GoogleAccount
from app.modules.auth.models import Session, UserToken
from app.modules.auth.repository import AuthRepository
from app.modules.jobs.service import Dispatch, commit, enqueue
from app.modules.users import service as users
from app.modules.users.models import User, UserStatus

GRACE = timedelta(seconds=30)
VERIFY_EMAIL, RESET_PASSWORD = "verify_email", "reset_password"
TOKEN_LIFETIME = {VERIFY_EMAIL: timedelta(days=3), RESET_PASSWORD: timedelta(hours=1)}
# Writing "last seen" on every request would be wasteful.
TOUCH_INTERVAL = timedelta(minutes=10)


class BadCredentials(AppError):
    status, code = 401, "bad_credentials"


class EmailTaken(AppError):
    status, code = 409, "email_taken"


@dataclass(frozen=True)
class Tokens:
    access: str
    refresh: str | None  # None when only the access token was renewed


@dataclass(frozen=True)
class Principal:
    user: User
    session_id: uuid.UUID


def _ensure_may_sign_in(user: User) -> None:
    if user.status == UserStatus.SUSPENDED:
        raise Forbidden("Обліковий запис призупинено. Напиши нам, якщо вважаєш це помилкою.", "suspended")


def _access(settings: Settings, session: Session) -> str:
    return security.sign_access(settings.secret_key, session.id, session.user_id, settings.access_lifetime)


def _start(session: AsyncSession, settings: Settings, user: User, user_agent: str) -> Tokens:
    _ensure_may_sign_in(user)
    users.reactivate_on_sign_in(session, user)
    refresh, now = security.new_token(), datetime.now(UTC)
    device = Session(
        id=uuid.uuid4(),
        user_id=user.id,
        refresh_hash=security.hash_token(refresh),
        user_agent=user_agent[:300],
        expires_at=now + settings.refresh_lifetime,
        last_seen_at=now,
    )
    AuthRepository(session).add(device)
    user.last_seen_at = now
    return Tokens(_access(settings, device), refresh)


async def register(
    session: AsyncSession,
    settings: Settings,
    dispatch: Dispatch,
    email: str,
    password: str,
    alias: str,
    user_agent: str,
) -> tuple[User, Tokens]:
    if await users.by_email(session, email):
        raise EmailTaken("Ця адреса вже зареєстрована. Увійди або віднови пароль.")
    user = await users.create(session, email, alias, password_hash=await security.hash_password(password))
    await _send_link(session, user, VERIFY_EMAIL)
    tokens = _start(session, settings, user, user_agent)
    await commit(session, dispatch)
    return user, tokens


async def login(
    session: AsyncSession, settings: Settings, email: str, password: str, user_agent: str
) -> tuple[User, Tokens]:
    user = await users.by_email(session, email)
    if not await security.verify_password(password, user.password_hash if user else None) or user is None:
        raise BadCredentials("Неправильна адреса або пароль.")
    tokens = _start(session, settings, user, user_agent)
    await session.commit()
    return user, tokens


async def login_google(
    session: AsyncSession, settings: Settings, account: GoogleAccount, user_agent: str
) -> tuple[User, Tokens]:
    if not account.email_verified or not account.email:
        raise Forbidden("Google не підтвердив цю адресу. Увійди іншим способом.", "google_unverified")
    user = await users.by_google_sub(session, account.sub)
    if user is None:
        user = await users.by_email(session, account.email)
        if user is None:
            user = await users.create(
                session, account.email, account.name, google_sub=account.sub, verified=True
            )
        else:
            if user.google_sub is not None:
                # This address belongs to an account linked to another Google account.
                raise Forbidden(
                    "Ця адреса вже пов’язана з іншим обліковим записом Google.", "google_mismatch"
                )
            if user.email_verified_at is None:
                # Someone registered this address without proving they own it. The owner is here now, so the
                # unproven password and its sessions are dropped.
                user.password_hash = None
                await AuthRepository(session).revoke(user.id, "email_claimed")
            user.google_sub = account.sub
            user.email_verified_at = user.email_verified_at or datetime.now(UTC)
    tokens = _start(session, settings, user, user_agent)
    await session.commit()
    return user, tokens


async def authenticate(session: AsyncSession, settings: Settings, access_token: str) -> Principal | None:
    claims = security.read_access(settings.secret_key, access_token)
    if claims is None:
        return None
    device = await AuthRepository(session).live_session(claims.session_id)
    if device is None or device.user_id != claims.user_id:
        return None
    user = await users.get(session, device.user_id)
    if user is None or user.status != UserStatus.ACTIVE:
        return None
    return Principal(user, device.id)


async def refresh(session: AsyncSession, settings: Settings, token: str) -> Tokens:
    repository, digest, now = AuthRepository(session), security.hash_token(token), datetime.now(UTC)
    device = await repository.by_refresh(digest)
    if device is not None:
        if (
            device.revoked_at is not None
            or device.expires_at <= now
            or not await _may_continue(session, device)
        ):
            raise NotAuthenticated("Сеанс завершено. Увійди знову.")
        new = security.new_token()
        device.previous_hash, device.refresh_hash = device.refresh_hash, security.hash_token(new)
        device.rotated_at = device.last_seen_at = now
        await users.touch(session, device.user_id)
        await session.commit()
        return Tokens(_access(settings, device), new)

    device = await repository.by_previous(digest)
    if device is None:
        raise NotAuthenticated("Сеанс завершено. Увійди знову.")
    within_grace = device.rotated_at is not None and now - device.rotated_at <= GRACE
    if within_grace and device.revoked_at is None and await _may_continue(session, device):
        # Another tab refreshed a moment ago and the browser already holds the new refresh token.
        return Tokens(_access(settings, device), None)
    if device.revoked_at is None:
        await repository.revoke(device.user_id, "reuse", session_id=device.id)
        await session.commit()
    raise NotAuthenticated("Сеанс завершено з міркувань безпеки. Увійди знову.")


async def _may_continue(session: AsyncSession, device: Session) -> bool:
    user = await users.get(session, device.user_id)
    return user is not None and user.status == UserStatus.ACTIVE


async def logout(session: AsyncSession, principal: Principal) -> None:
    await AuthRepository(session).revoke(principal.user.id, "logout", session_id=principal.session_id)
    await session.commit()


async def logout_by_refresh(session: AsyncSession, token: str) -> None:
    """Signing out still works when the access token has already expired."""
    device = await AuthRepository(session).by_refresh(security.hash_token(token))
    if device is not None:
        await AuthRepository(session).revoke(device.user_id, "logout", session_id=device.id)
        await session.commit()


async def sessions(session: AsyncSession, principal: Principal) -> Sequence[Session]:
    return await AuthRepository(session).sessions_of(principal.user.id)


async def end_session(session: AsyncSession, principal: Principal, session_id: uuid.UUID) -> None:
    await AuthRepository(session).revoke(principal.user.id, "ended_by_owner", session_id=session_id)
    await session.commit()


# Email links


async def _send_link(session: AsyncSession, user: User, purpose: str) -> None:
    """The worker creates the link, so the secret is never stored in the job."""
    key = f"email.link:{purpose}:{user.id}:{uuid.uuid4().hex}"
    await enqueue(session, "email.link", {"user": str(user.id), "purpose": purpose}, key)


async def resend_verification(session: AsyncSession, dispatch: Dispatch, principal: Principal) -> None:
    if principal.user.email_verified_at is None:
        await _send_link(session, principal.user, VERIFY_EMAIL)
        await commit(session, dispatch)


async def forgot_password(session: AsyncSession, dispatch: Dispatch, email: str) -> None:
    """Says nothing about whether the account exists."""
    user = await users.by_email(session, email)
    if user is not None and user.status != UserStatus.SUSPENDED:
        await _send_link(session, user, RESET_PASSWORD)
        await commit(session, dispatch)


async def _redeem(session: AsyncSession, token: str, purpose: str) -> User:
    user_id = await AuthRepository(session).take_token(security.hash_token(token), purpose)
    user = await users.get(session, user_id) if user_id else None
    if user is None:
        raise Invalid("Посилання недійсне або застаріло. Замов нове.", "bad_token")
    return user


async def verify_email(session: AsyncSession, token: str) -> None:
    user = await _redeem(session, token, VERIFY_EMAIL)
    user.email_verified_at = user.email_verified_at or datetime.now(UTC)
    await session.commit()


async def reset_password(session: AsyncSession, token: str, password: str) -> None:
    user = await _redeem(session, token, RESET_PASSWORD)
    user.password_hash = await security.hash_password(password)
    # Opening the letter proves the address.
    user.email_verified_at = user.email_verified_at or datetime.now(UTC)
    repository = AuthRepository(session)
    await repository.drop_tokens(user.id, RESET_PASSWORD)
    await repository.revoke(user.id, "password_reset")
    audit.record(session, user, "user.password_reset", "user", user.id, user.profile.alias)
    await session.commit()


async def change_password(session: AsyncSession, principal: Principal, current: str, new: str) -> None:
    user = principal.user
    if user.password_hash and not await security.verify_password(current, user.password_hash):
        raise Invalid("Поточний пароль неправильний.", "bad_password")
    user.password_hash = await security.hash_password(new)
    await AuthRepository(session).revoke(user.id, "password_changed", keep=principal.session_id)
    audit.record(session, user, "user.password_change", "user", user.id, user.profile.alias)
    await session.commit()


LETTERS = {
    VERIFY_EMAIL: (
        "Підтверди свою адресу",
        "/verify-email",
        "Вітаємо в Escapism! Щоб підтвердити адресу, відкрий посилання (діє три дні):",
    ),
    RESET_PASSWORD: (
        "Новий пароль для Escapism",
        "/reset-password",
        "Щоб задати новий пароль, відкрий посилання (діє одну годину). "
        "Якщо ти не просив(-ла) нового пароля, просто видали цей лист:",
    ),
}


async def send_link(session: AsyncSession, settings: Settings, user_id: uuid.UUID, purpose: str) -> str:
    """The job handler. The token is saved in the job's own transaction, which commits after the letter
    leaves: if sending fails, no token remains; if saving fails after sending, the retry sends a
    working link."""
    user = await users.get(session, user_id)
    if user is None or user.status == UserStatus.SUSPENDED:
        return "account is gone or suspended"
    if purpose == VERIFY_EMAIL and user.email_verified_at is not None:
        return "already verified"
    token = security.new_token()
    AuthRepository(session).add(
        UserToken(
            token_hash=security.hash_token(token),
            user_id=user.id,
            purpose=purpose,
            expires_at=datetime.now(UTC) + TOKEN_LIFETIME[purpose],
        )
    )
    await session.flush()
    subject, path, text = LETTERS[purpose]
    # After "#" the token stays in the browser: it reaches neither server logs nor the Referer header.
    link = f"{settings.site_url.rstrip('/')}{path}#{token}"
    return await send(settings, Letter(user.email, subject, f"{text}\n\n{link}\n"))
