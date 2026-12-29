from fastapi import APIRouter

from app.api.dependencies import SessionDep, UserDep
from app.modules.decor import service
from app.modules.decor.schemas import Decor

router = APIRouter(tags=["decor"])


@router.get("/decor")
async def site_decor(session: SessionDep) -> Decor:
    return await service.public(session)


@router.put("/admin/decor")
async def save_site_decor(body: Decor, actor: UserDep, session: SessionDep) -> Decor:
    return await service.save(session, actor, body)
