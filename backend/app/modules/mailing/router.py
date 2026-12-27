"""Service letters, for administrators."""

from fastapi import APIRouter

from app.api import rate_limit
from app.api.dependencies import RedisDep, SessionDep, SettingsDep, UserDep
from app.modules.mailing import service
from app.modules.mailing.schemas import MailOut, TestLetterOut

router = APIRouter(prefix="/admin/mail", tags=["administration"])


@router.get("")
async def overview(actor: UserDep, session: SessionDep, settings: SettingsDep) -> MailOut:
    return await service.overview(session, settings, actor)


@router.post("/test")
async def send_test(actor: UserDep, settings: SettingsDep, redis: RedisDep) -> TestLetterOut:
    await rate_limit.check(redis, "mail_test", str(actor.id))
    return await service.send_test(settings, actor)
