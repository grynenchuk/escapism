"""Invitations: one's own link, and what a visitor who opened one sees."""

from typing import Annotated

from fastapi import APIRouter, Path

from app.api.dependencies import SessionDep, SettingsDep, UserDep
from app.modules.referrals import service
from app.modules.referrals.schemas import InvitationsOut, InviterOut

router = APIRouter(tags=["invitations"])


@router.get("/me/invitations")
async def my_invitations(user: UserDep, session: SessionDep, settings: SettingsDep) -> InvitationsOut:
    return await service.mine(session, settings, user)


@router.get("/invitations/{code}")
async def invitation(code: Annotated[str, Path(max_length=16)], session: SessionDep) -> InviterOut:
    return await service.look(session, code)
