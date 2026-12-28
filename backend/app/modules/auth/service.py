"""Signing in and out, sessions, one-time links and passwords.

A session has two tokens. The access token is signed, lives fifteen minutes and names its session; the
session and its account are still checked on every request, so revoking or suspending applies at once. The
refresh token is random, lives thirty days and is replaced on every use. Presenting a replaced refresh token
means either two tabs refreshed at the same moment (allowed for a few seconds) or the token was stolen, and
then the session ends.

Sessions and tokens are read and written through `AuthRepository`; accounts through the users service.
"""

import secrets
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import Settings
from app.core.errors import AppError, Forbidden, Invalid, NotAuthenticated
from app.modules.analytics import tracking
from app.modules.audit import service as audit
from app.modules.auth.google import Google, GoogleAccount
from app.modules.auth.models import Session, SessionEndReason, TokenPurpose
from app.modules.auth.repository import AuthRepository
from app.modules.jobs.service import Dispatch, commit, enqueue
from app.modules.mailing import service as mailing
from app.modules.mailing.letters import LetterKind
from app.modules.referrals import service as referrals
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission
from app.modules.users.service import EmailTaken
from app.modules.wallet import rewards

GRACE = timedelta(seconds=30)
TOKEN_LIFETIME = {
    TokenPurpose.VERIFY_EMAIL: timedelta(days=3),
    TokenPurpose.RESET_PASSWORD: timedelta(hours=1),
}
EMAIL_LINK_JOB = mailing.LINK_JOB


class BadCredentials(AppError):
    status, code = 401, "bad_credentials"


class SessionEnded(NotAuthenticated):
    """The refresh token no longer works. The API removes the session cookies along with the error."""

    clear_session = True


class GoogleRefused(AppError):
    """Google sign-in did not finish. The code becomes `?error=` on the sign-in page."""


@dataclass(frozen=True)
class Tokens:
    access: str
    refresh: str | None  # None when only the access token was renewed


@dataclass(frozen=True)
class Principal:
    user: User
    session_id: uuid.UUID


# Signing in


async def register(
    session: AsyncSession,
    settings: Settings,
    dispatch: Dispatch,
    email: str,
    password: str,
    alias: str,
    user_agent: str,
    invite: str | None = None,
    *,
    is_public: bool = False,
) -> tuple[User, Tokens]:
    if await users.by_email(session, email):
        raise EmailTaken()
    user = await users.create(session, email, alias, password_hash=await security.hash_password(password))
    if is_public:
        users.open_profile(session, user)
    await rewards.award(session, user.id, "welcome", "once")
    await referrals.join(session, user.id, invite)
    await _tell_admins(session, user)
    await _send_link(session, user, TokenPurpose.VERIFY_EMAIL)
    tokens = await _start(session, settings, user, user_agent)
    await commit(session, dispatch)
    return user, tokens


async def _tell_admins(session: AsyncSession, user: User) -> None:
    """Those who look after people hear of each newcomer. The caller commits."""
    await notify(
        session,
        await users.ids_with(session, Permission.USER_VIEW),
        user.id,
        NotificationKind.USER_REGISTERED,
        group=f"registered:{user.id}",
        subject=user.profile.alias,
        link=f"/admin/users/{user.id}",
    )


async def login(
    session: AsyncSession, settings: Settings, email: str, password: str, user_agent: str
) -> tuple[User, Tokens]:
    user = await users.by_email(session, email)
    # The password is checked even without an account, so the answer takes as long either way.
    if not await security.verify_password(password, user.password_hash if user else None) or user is None:
        raise BadCredentials("Неправильна адреса або пароль.")
    tokens = await _start(session, settings, user, user_agent)
    await session.commit()
    return user, tokens


async def authenticate(session: AsyncSession, settings: Settings, access_token: str) -> Principal | None:
    """The signed-in person of a request, or None."""
    claims = security.read_access(settings.secret_key, access_token)
    if claims is None:
        return None
    device = await AuthRepository(session).live_session(claims.session_id)
    if device is None or device.user_id != claims.user_id:
        return None
    user = await users.get(session, device.user_id)
    if user is None or not users.is_active(user):
        return None
    return Principal(user, device.id)


async def refresh(session: AsyncSession, settings: Settings, token: str | None) -> Tokens:
    if not token:
        raise SessionEnded()
    repository, digest, now = AuthRepository(session), security.hash_token(token), datetime.now(UTC)
    device = await repository.by_refresh(digest)
    if device is not None:
        if (
            device.revoked_at is not None
            or device.expires_at <= now
            or not await _may_continue(session, device)
        ):
            raise SessionEnded("Сеанс завершено. Увійди знову.")
        new = security.new_token()
        repository.rotate(device, security.hash_token(new), now)
        await users.touch(session, device.user_id)
        await session.commit()
        return Tokens(_access(settings, device), new)

    device = await repository.by_previous(digest)
    if device is None:
        raise SessionEnded("Сеанс завершено. Увійди знову.")
    within_grace = device.rotated_at is not None and now - device.rotated_at <= GRACE
    if within_grace and device.revoked_at is None and await _may_continue(session, device):
        # Another tab refreshed a moment ago and the browser already holds the new refresh token.
        return Tokens(_access(settings, device), None)
    if device.revoked_at is None:
        await repository.revoke(device.user_id, SessionEndReason.REUSE, session_id=device.id)
        await session.commit()
    raise SessionEnded("Сеанс завершено з міркувань безпеки. Увійди знову.")


async def sign_out(
    session: AsyncSession, settings: Settings, access: str | None, refresh: str | None
) -> None:
    """Ends the session of either token, so signing out works after the access token has expired."""
    repository = AuthRepository(session)
    principal = await authenticate(session, settings, access) if access else None
    if principal is not None:
        await repository.revoke(principal.user.id, SessionEndReason.LOGOUT, session_id=principal.session_id)
    elif refresh and (device := await repository.by_refresh(security.hash_token(refresh))) is not None:
        await repository.revoke(device.user_id, SessionEndReason.LOGOUT, session_id=device.id)
    await session.commit()


# Google


@dataclass(frozen=True)
class GoogleStart:
    url: str
    state: str  # signed; kept in a cookie until Google sends the person back


def google_start(
    settings: Settings, google: Google | None, next_path: str | None, invite: str | None = None
) -> GoogleStart:
    if google is None:
        raise GoogleRefused("Вхід через Google не налаштовано.", "google_unavailable")
    state, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(48)
    url = google.authorization_url(state, security.pkce_challenge(verifier), _callback_url(settings))
    saved = "\n".join([state, verifier, safe_next(next_path), _one_line(invite)])
    return GoogleStart(url, security.sign_value(settings.secret_key, saved))


async def google_finish(
    session: AsyncSession,
    settings: Settings,
    google: Google | None,
    saved_state: str | None,
    code: str,
    state: str,
    user_agent: str,
) -> tuple[Tokens, str]:
    """Returns the session and the path to send the person back to."""
    if google is None:
        raise GoogleRefused("Вхід через Google не налаштовано.", "google_unavailable")
    saved = security.read_value(settings.secret_key, saved_state) if saved_state else None
    parts = saved.split("\n") if saved else []
    if len(parts) != 4 or not code or not security.same_secret(parts[0], state):
        raise GoogleRefused("Вхід через Google перервано.", "google")
    account = await google.account(code, parts[1], _callback_url(settings))
    tokens = await _login_google(session, settings, account, user_agent, parts[3])
    return tokens, parts[2]


def _one_line(value: str | None) -> str:
    return "".join((value or "").split())[:16]


def safe_next(value: str | None) -> str:
    """Only a path on this site, so the sign-in cannot be used to send people elsewhere."""
    if value and value.startswith("/") and not value.startswith("//") and "\\" not in value:
        return value
    return "/"


async def _login_google(
    session: AsyncSession, settings: Settings, account: GoogleAccount, user_agent: str, invite: str
) -> Tokens:
    if not account.email_verified or not account.email:
        raise Forbidden("Google не підтвердив цю адресу. Увійди іншим способом.", "google_unverified")
    user = await users.by_google_sub(session, account.sub)
    if user is None:
        user = await users.by_email(session, account.email)
        if user is None:
            user = await users.create(
                session, account.email, account.name, google_sub=account.sub, verified=True
            )
            await rewards.award(session, user.id, "welcome", "once")
            await referrals.join(session, user.id, invite)
            await mailing.request(session, user.id, LetterKind.WELCOME, once=True)
            await _tell_admins(session, user)
        else:
            if user.google_sub is not None:
                # This address belongs to an account linked to another Google account.
                raise Forbidden(
                    "Ця адреса вже пов’язана з іншим обліковим записом Google.", "google_mismatch"
                )
            if user.email_verified_at is None:
                # Someone registered this address without proving they own it. The owner is here now, so the
                # unproven password and its sessions are dropped.
                users.set_password_hash(user, None)
                await AuthRepository(session).revoke(user.id, SessionEndReason.EMAIL_CLAIMED)
            users.link_google(user, account.sub)
    tokens = await _start(session, settings, user, user_agent)
    await session.commit()
    return tokens


# The signed-in person's sessions and password


async def sessions(session: AsyncSession, principal: Principal) -> Sequence[Session]:
    return await AuthRepository(session).sessions_of(principal.user.id)


async def end_session(session: AsyncSession, principal: Principal, session_id: uuid.UUID) -> None:
    await AuthRepository(session).revoke(
        principal.user.id, SessionEndReason.ENDED_BY_OWNER, session_id=session_id
    )
    await session.commit()


async def change_password(
    session: AsyncSession, dispatch: Dispatch, principal: Principal, current: str, new: str
) -> None:
    """Other devices are signed out; this one stays."""
    user = principal.user
    if user.password_hash and not await security.verify_password(current, user.password_hash):
        raise Invalid("Поточний пароль неправильний.", "bad_password")
    users.set_password_hash(user, await security.hash_password(new))
    await AuthRepository(session).revoke(
        user.id, SessionEndReason.PASSWORD_CHANGED, keep=principal.session_id
    )
    audit.record(session, user, "user.password_change", "user", user.id, user.profile.alias)
    await mailing.request(session, user.id, LetterKind.PASSWORD_CHANGED)
    await commit(session, dispatch)


# One-time links


async def resend_verification(session: AsyncSession, dispatch: Dispatch, principal: Principal) -> None:
    if principal.user.email_verified_at is None:
        await _send_link(session, principal.user, TokenPurpose.VERIFY_EMAIL)
        await commit(session, dispatch)


async def forgot_password(session: AsyncSession, dispatch: Dispatch, email: str) -> None:
    """Says nothing about whether the account exists."""
    user = await users.by_email(session, email)
    if user is not None and not users.is_suspended(user):
        await _send_link(session, user, TokenPurpose.RESET_PASSWORD)
        await commit(session, dispatch)


async def verify_email(session: AsyncSession, dispatch: Dispatch, token: str) -> None:
    user = await _redeem(session, token, TokenPurpose.VERIFY_EMAIL)
    users.confirm_email(user)
    await mailing.request(session, user.id, LetterKind.WELCOME, once=True)
    await commit(session, dispatch)


async def reset_password(session: AsyncSession, dispatch: Dispatch, token: str, password: str) -> None:
    """Ends every session of the account, so the person signs in again with the new password."""
    user = await _redeem(session, token, TokenPurpose.RESET_PASSWORD)
    users.set_password_hash(user, await security.hash_password(password))
    users.confirm_email(user)  # opening the letter proves the address
    repository = AuthRepository(session)
    await repository.drop_tokens(user.id, TokenPurpose.RESET_PASSWORD)
    await repository.revoke(user.id, SessionEndReason.PASSWORD_RESET)
    audit.record(session, user, "user.password_reset", "user", user.id, user.profile.alias)
    await mailing.request(session, user.id, LetterKind.PASSWORD_CHANGED)
    await commit(session, dispatch)


async def send_link(
    session: AsyncSession, settings: Settings, user_id: uuid.UUID, purpose: TokenPurpose
) -> str:
    """The job handler. The token is saved in the job's own transaction, which commits after the letter
    leaves: if sending fails, no token remains; if saving fails after sending, the retry sends a
    working link."""
    user = await users.get(session, user_id)
    if user is None or users.is_suspended(user):
        return "account is gone or suspended"
    if purpose == TokenPurpose.VERIFY_EMAIL and user.email_verified_at is not None:
        return "already verified"
    token = security.new_token()
    expires_at = datetime.now(UTC) + TOKEN_LIFETIME[purpose]
    AuthRepository(session).add_token(user.id, security.hash_token(token), purpose, expires_at)
    await session.flush()
    return await mailing.write(settings, user, LetterKind(purpose), token)


# Helpers


async def _start(session: AsyncSession, settings: Settings, user: User, user_agent: str) -> Tokens:
    users.sign_in(session, user)
    await tracking.mark_active(session, user.id)
    refresh_token, now = security.new_token(), datetime.now(UTC)
    device = AuthRepository(session).open_session(
        user.id, security.hash_token(refresh_token), user_agent[:300], now, now + settings.refresh_lifetime
    )
    return Tokens(_access(settings, device), refresh_token)


def _access(settings: Settings, device: Session) -> str:
    return security.sign_access(settings.secret_key, device.id, device.user_id, settings.access_lifetime)


def _callback_url(settings: Settings) -> str:
    return f"{settings.site_url.rstrip('/')}/api/v1/auth/google/callback"


async def _may_continue(session: AsyncSession, device: Session) -> bool:
    user = await users.get(session, device.user_id)
    return user is not None and users.is_active(user)


async def _send_link(session: AsyncSession, user: User, purpose: TokenPurpose) -> None:
    """The worker creates the link, so the secret is never stored in the job."""
    key = f"{EMAIL_LINK_JOB}:{purpose}:{user.id}:{uuid.uuid4().hex}"
    await enqueue(session, EMAIL_LINK_JOB, {"user": str(user.id), "purpose": purpose}, key)


async def _redeem(session: AsyncSession, token: str, purpose: TokenPurpose) -> User:
    user_id = await AuthRepository(session).take_token(security.hash_token(token), purpose)
    user = await users.get(session, user_id) if user_id else None
    if user is None:
        raise Invalid("Посилання недійсне або застаріло. Замов нове.", "bad_token")
    return user
