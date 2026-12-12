"""Session cookies. Both are HttpOnly, so no script on the page can read them."""

from fastapi import Response

from app.core.config import Settings

ACCESS, REFRESH, GOOGLE_STATE = "esc_access", "esc_refresh", "esc_google"
ACCESS_PATH, REFRESH_PATH, GOOGLE_PATH = "/api", "/api/v1/auth", "/api/v1/auth/google"


def _set(response: Response, name: str, value: str, path: str, max_age: int) -> None:
    response.set_cookie(name, value, max_age=max_age, path=path, httponly=True, secure=True, samesite="lax")


def set_session(response: Response, settings: Settings, access: str, refresh: str | None) -> None:
    _set(response, ACCESS, access, ACCESS_PATH, int(settings.access_lifetime.total_seconds()))
    if refresh is not None:
        _set(response, REFRESH, refresh, REFRESH_PATH, int(settings.refresh_lifetime.total_seconds()))


def clear_session(response: Response) -> None:
    response.delete_cookie(ACCESS, path=ACCESS_PATH, httponly=True, secure=True, samesite="lax")
    response.delete_cookie(REFRESH, path=REFRESH_PATH, httponly=True, secure=True, samesite="lax")


def set_google_state(response: Response, value: str) -> None:
    _set(response, GOOGLE_STATE, value, GOOGLE_PATH, 600)


def clear_google_state(response: Response) -> None:
    response.delete_cookie(GOOGLE_STATE, path=GOOGLE_PATH, httponly=True, secure=True, samesite="lax")
