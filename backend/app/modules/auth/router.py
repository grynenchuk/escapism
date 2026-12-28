"""HTTP for signing in: reads the request, calls the auth service, sets cookies and answers."""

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
from app.core.config import Settings
from app.core.errors import AppError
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

RefreshCookie = Annotated[str | None, Cookie(alias=cookies.REFRESH)]
AccessCookie = Annotated[str | None, Cookie(alias=cookies.ACCESS)]
GoogleStateCookie = Annotated[str | None, Cookie(alias=cookies.GOOGLE_STATE)]


def _agent(request: Request) -> str:
    return request.headers.get("user-agent", "")


# Email and password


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
        session,
        settings,
        dispatch,
        body.email,
        body.password,
        body.alias,
        _agent(request),
        body.invite,
        is_public=body.is_public,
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
    response: Response, session: SessionDep, settings: SettingsDep, refresh_token: RefreshCookie = None
) -> None:
    """Renews the access cookie. The frontend calls it when a request is answered with 401."""
    tokens = await auth.refresh(session, settings, refresh_token)
    cookies.set_session(response, settings, tokens.access, tokens.refresh)


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
    access_token: AccessCookie = None,
    refresh_token: RefreshCookie = None,
) -> None:
    """Always succeeds and always clears the cookies, even when the session has already ended."""
    await auth.sign_out(session, settings, access_token, refresh_token)
    cookies.clear_session(response)


@router.post("/auth/verify-email", status_code=status.HTTP_204_NO_CONTENT)
async def verify_email(
    body: OneTimeToken, request: Request, session: SessionDep, redis: RedisDep, dispatch: DispatchDep
) -> None:
    await rate_limit.check(redis, "token", rate_limit.client_address(request))
    await auth.verify_email(session, dispatch, body.token)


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
    body: PasswordReset,
    request: Request,
    response: Response,
    session: SessionDep,
    redis: RedisDep,
    dispatch: DispatchDep,
) -> None:
    """Ends every session of the account, so the person signs in again with the new password."""
    await rate_limit.check(redis, "token", rate_limit.client_address(request))
    await auth.reset_password(session, dispatch, body.token, body.password)
    cookies.clear_session(response)


# Google


@router.get("/auth/google", status_code=status.HTTP_303_SEE_OTHER, response_class=RedirectResponse)
async def google_start(
    settings: SettingsDep,
    google: GoogleDep,
    next: Annotated[str | None, Query(max_length=300)] = None,
    invite: Annotated[str | None, Query(max_length=16)] = None,
) -> RedirectResponse:
    """Sends the browser to Google, or back to the sign-in page if Google sign-in is not configured."""
    try:
        start = auth.google_start(settings, google, next, invite)
    except AppError as error:
        return _back_to_sign_in(settings, error.code)
    response = RedirectResponse(start.url, status.HTTP_303_SEE_OTHER)
    cookies.set_google_state(response, start.state)
    return response


@router.get("/auth/google/callback", status_code=status.HTTP_303_SEE_OTHER, response_class=RedirectResponse)
async def google_callback(
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    google: GoogleDep,
    code: str = "",
    state: str = "",
    saved_state: GoogleStateCookie = None,
) -> RedirectResponse:
    """Google sends the person here. Errors go back to the sign-in page as `?error=<code>`."""
    try:
        tokens, next_path = await auth.google_finish(
            session, settings, google, saved_state, code, state, _agent(request)
        )
    except AppError as error:
        return _back_to_sign_in(settings, error.code)
    response = RedirectResponse(_site(settings, next_path), status.HTTP_303_SEE_OTHER)
    cookies.clear_google_state(response)
    cookies.set_session(response, settings, tokens.access, tokens.refresh)
    return response


def _site(settings: Settings, path: str) -> str:
    return f"{settings.site_url.rstrip('/')}{path}"


def _back_to_sign_in(settings: Settings, code: str) -> RedirectResponse:
    response = RedirectResponse(_site(settings, f"/sign-in?error={code}"), status.HTTP_303_SEE_OTHER)
    cookies.clear_google_state(response)
    return response


# The signed-in person's own sessions and password


@router.get("/me/sessions")
async def my_sessions(principal: PrincipalDep, session: SessionDep) -> list[SessionOut]:
    return [SessionOut.of(device, principal.session_id) for device in await auth.sessions(session, principal)]


@router.delete("/me/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def end_session(session_id: uuid.UUID, principal: PrincipalDep, session: SessionDep) -> None:
    await auth.end_session(session, principal, session_id)


@router.post("/me/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    body: PasswordChange,
    request: Request,
    principal: PrincipalDep,
    session: SessionDep,
    redis: RedisDep,
    dispatch: DispatchDep,
) -> None:
    """Other devices are signed out; this one stays."""
    await rate_limit.check(redis, "password", rate_limit.client_address(request), str(principal.user.id))
    await auth.change_password(session, dispatch, principal, body.current, body.new)
