import secrets
import uuid
from typing import Annotated

from fastapi import APIRouter, Cookie, Query, Request, Response, status
from fastapi.responses import RedirectResponse

from app.api import cookies, rate_limit
from app.api.dependencies import (
    DispatchDep,
    GoogleDep,
    PrincipalDep,
    RedisDep,
    SessionDep,
    SettingsDep,
)
from app.core import security
from app.core.config import Settings
from app.core.errors import AppError, NotAuthenticated
from app.modules.auth import service as auth
from app.modules.auth.schemas import (
    Credentials,
    EmailOnly,
    OneTimeToken,
    PasswordChange,
    PasswordReset,
    Registration,
    SessionOut,
)
from app.modules.users.schemas import Me

router = APIRouter(tags=["auth"])


class _SignedOut(NotAuthenticated):
    """Tells the error handler to remove the session cookies along with the error."""

    clear_session = True


def _agent(request: Request) -> str:
    return request.headers.get("user-agent", "")


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
async def register(
    body: Registration,
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
    redis: RedisDep,
    dispatch: DispatchDep,
) -> Me:
    await rate_limit.check(redis, "register", rate_limit.client_address(request), body.email)
    user, tokens = await auth.register(
        session, settings, dispatch, body.email, body.password, body.alias, _agent(request)
    )
    cookies.set_session(response, settings, tokens.access, tokens.refresh)
    return Me.of(user)


@router.post("/auth/login")
async def login(
    body: Credentials,
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
    redis: RedisDep,
) -> Me:
    await rate_limit.check(redis, "login", rate_limit.client_address(request), body.email)
    user, tokens = await auth.login(session, settings, body.email, body.password, _agent(request))
    cookies.set_session(response, settings, tokens.access, tokens.refresh)
    return Me.of(user)


@router.post("/auth/refresh", status_code=status.HTTP_204_NO_CONTENT)
async def refresh(
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
    esc_refresh: Annotated[str | None, Cookie()] = None,
) -> None:
    """Renews the access cookie. The frontend calls it when a request is answered with 401."""
    if not esc_refresh:
        raise NotAuthenticated()
    try:
        tokens = await auth.refresh(session, settings, esc_refresh)
    except NotAuthenticated as error:
        # The error handler builds its own response, so the cookies are cleared through the exception.
        raise _SignedOut(error.message) from None
    cookies.set_session(response, settings, tokens.access, tokens.refresh)


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
    esc_refresh: Annotated[str | None, Cookie()] = None,
) -> None:
    """Always succeeds and always clears the cookies, even when the session has already ended."""
    token = request.cookies.get(cookies.ACCESS)
    principal = await auth.authenticate(session, settings, token) if token else None
    if principal is not None:
        await auth.logout(session, principal)
    elif esc_refresh:
        await auth.logout_by_refresh(session, esc_refresh)
    cookies.clear_session(response)


@router.post("/auth/verify-email", status_code=status.HTTP_204_NO_CONTENT)
async def verify_email(body: OneTimeToken, request: Request, session: SessionDep, redis: RedisDep) -> None:
    await rate_limit.check(redis, "token", rate_limit.client_address(request))
    await auth.verify_email(session, body.token)


@router.post("/auth/verify-email/resend", status_code=status.HTTP_204_NO_CONTENT)
async def resend_verification(
    request: Request, principal: PrincipalDep, session: SessionDep, redis: RedisDep, dispatch: DispatchDep
) -> None:
    await rate_limit.check(redis, "resend", rate_limit.client_address(request), str(principal.user.id))
    await auth.resend_verification(session, dispatch, principal)


@router.post("/auth/password/forgot", status_code=status.HTTP_204_NO_CONTENT)
async def forgot_password(
    body: EmailOnly, request: Request, session: SessionDep, redis: RedisDep, dispatch: DispatchDep
) -> None:
    """Answers the same whether or not the address has an account."""
    await rate_limit.check(redis, "forgot", rate_limit.client_address(request), body.email)
    await auth.forgot_password(session, dispatch, body.email)


@router.post("/auth/password/reset", status_code=status.HTTP_204_NO_CONTENT)
async def reset_password(
    body: PasswordReset, request: Request, response: Response, session: SessionDep, redis: RedisDep
) -> None:
    """Ends every session of the account, so the person signs in again with the new password."""
    await rate_limit.check(redis, "token", rate_limit.client_address(request))
    await auth.reset_password(session, body.token, body.password)
    cookies.clear_session(response)


# Google


def _callback_url(settings: Settings) -> str:
    return f"{settings.site_url.rstrip('/')}/api/v1/auth/google/callback"


def _safe_next(value: str | None) -> str:
    """Only a path on this site, so the sign-in cannot be used to send people elsewhere."""
    if value and value.startswith("/") and not value.startswith("//") and "\\" not in value:
        return value
    return "/"


@router.get("/auth/google", status_code=status.HTTP_303_SEE_OTHER, response_class=RedirectResponse)
async def google_start(
    settings: SettingsDep, google: GoogleDep, next: Annotated[str | None, Query(max_length=300)] = None
) -> RedirectResponse:
    """Sends the browser to Google. Without Google configured, back to the sign-in page with an explanation."""
    if google is None:
        return _back_to_sign_in(settings, "google_unavailable")
    state, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(48)
    url = google.authorization_url(state, security.pkce_challenge(verifier), _callback_url(settings))
    response = RedirectResponse(url, status.HTTP_303_SEE_OTHER)
    value = "\n".join([state, verifier, _safe_next(next)])
    cookies.set_google_state(response, security.sign_value(settings.secret_key, value))
    return response


def _back_to_sign_in(settings: Settings, code: str) -> RedirectResponse:
    response = RedirectResponse(
        f"{settings.site_url.rstrip('/')}/sign-in?error={code}", status.HTTP_303_SEE_OTHER
    )
    cookies.clear_google_state(response)
    return response


@router.get("/auth/google/callback", status_code=status.HTTP_303_SEE_OTHER, response_class=RedirectResponse)
async def google_callback(
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    google: GoogleDep,
    code: str = "",
    state: str = "",
    esc_google: Annotated[str | None, Cookie()] = None,
) -> RedirectResponse:
    if google is None:
        return _back_to_sign_in(settings, "google_unavailable")
    saved = security.read_value(settings.secret_key, esc_google) if esc_google else None
    parts = saved.split("\n") if saved else []
    if len(parts) != 3 or not code or not secrets.compare_digest(parts[0], state):
        return _back_to_sign_in(settings, "google")
    try:
        account = await google.account(code, parts[1], _callback_url(settings))
        _, tokens = await auth.login_google(session, settings, account, _agent(request))
    except AppError as error:
        return _back_to_sign_in(settings, error.code)
    site = settings.site_url.rstrip("/")
    response = RedirectResponse(f"{site}{_safe_next(parts[2])}", status.HTTP_303_SEE_OTHER)
    cookies.clear_google_state(response)
    cookies.set_session(response, settings, tokens.access, tokens.refresh)
    return response


# The signed-in person's own sessions and password


@router.get("/me/sessions")
async def my_sessions(principal: PrincipalDep, session: SessionDep) -> list[SessionOut]:
    return [
        SessionOut(
            id=item.id,
            user_agent=item.user_agent,
            created_at=item.created_at,
            last_seen_at=item.last_seen_at,
            current=item.id == principal.session_id,
        )
        for item in await auth.sessions(session, principal)
    ]


@router.delete("/me/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def end_session(session_id: uuid.UUID, principal: PrincipalDep, session: SessionDep) -> None:
    await auth.end_session(session, principal, session_id)


@router.post("/me/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    body: PasswordChange, request: Request, principal: PrincipalDep, session: SessionDep, redis: RedisDep
) -> None:
    """Other devices are signed out; this one stays."""
    await rate_limit.check(redis, "password", rate_limit.client_address(request), str(principal.user.id))
    await auth.change_password(session, principal, body.current, body.new)
