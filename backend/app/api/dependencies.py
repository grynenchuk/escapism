from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Request
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.cookies import ACCESS
from app.core.config import Settings
from app.core.errors import Forbidden, NotAuthenticated
from app.infrastructure.database import Database
from app.modules.auth import service as auth
from app.modules.auth.google import Google
from app.modules.jobs.service import Dispatch
from app.modules.users.models import User


def get_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def get_database(request: Request) -> Database:
    database: Database = request.app.state.database
    return database


def get_redis(request: Request) -> Redis:
    redis: Redis = request.app.state.redis
    return redis


def get_dispatch(request: Request) -> Dispatch:
    dispatch: Dispatch = request.app.state.dispatch
    return dispatch


SettingsDep = Annotated[Settings, Depends(get_settings)]
DatabaseDep = Annotated[Database, Depends(get_database)]
RedisDep = Annotated[Redis, Depends(get_redis)]
DispatchDep = Annotated[Dispatch, Depends(get_dispatch)]


async def get_session(database: DatabaseDep) -> AsyncIterator[AsyncSession]:
    async with database.session() as session:
        yield session


SessionDep = Annotated[AsyncSession, Depends(get_session)]


def get_google(request: Request) -> Google:
    google: Google | None = request.app.state.google
    if google is None:
        raise Forbidden("Вхід через Google зараз недоступний.", "google_unavailable")
    return google


GoogleDep = Annotated[Google, Depends(get_google)]


async def get_principal(request: Request, session: SessionDep, settings: SettingsDep) -> auth.Principal:
    token = request.cookies.get(ACCESS)
    principal = await auth.authenticate(session, settings, token) if token else None
    if principal is None:
        raise NotAuthenticated()
    return principal


PrincipalDep = Annotated[auth.Principal, Depends(get_principal)]


def get_user(principal: PrincipalDep) -> User:
    return principal.user


UserDep = Annotated[User, Depends(get_user)]

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
# Browsers send a custom header only after asking the server, which never allows other sites to; plain
# forms cannot send it at all. With the Origin check, other sites cannot act in a signed-in person's name.
CSRF_HEADER, CSRF_VALUE = "x-requested-with", "escapism"


def check_origin(request: Request, settings: SettingsDep) -> None:
    if request.method in SAFE_METHODS:
        return
    origin = request.headers.get("origin", "").rstrip("/")
    if request.headers.get(CSRF_HEADER) != CSRF_VALUE or origin not in settings.allowed_origins:
        raise Forbidden("Запит надіслано не з сайту Escapism.", "bad_origin")
