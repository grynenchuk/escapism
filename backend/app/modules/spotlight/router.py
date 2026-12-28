"""Who the readers noticed most last week."""

from fastapi import APIRouter

from app.api.dependencies import SessionDep, UserDep
from app.modules.spotlight import service
from app.modules.spotlight.schemas import MySpotlightOut, SpotlightOut, WeekAuthorOut

router = APIRouter(tags=["showcase"])


@router.get("/spotlight")
async def spotlight(session: SessionDep) -> SpotlightOut:
    return await service.current(session)


@router.get("/spotlight/authors")
async def week_authors(session: SessionDep) -> list[WeekAuthorOut]:
    return await service.authors(session)


@router.get("/spotlight/voices")
async def new_voices(session: SessionDep) -> list[WeekAuthorOut]:
    return await service.voices(session)


@router.get("/me/spotlight")
async def my_spotlight(user: UserDep, session: SessionDep) -> MySpotlightOut:
    return await service.mine(session, user)
