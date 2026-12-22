"""Every query of the simulator."""

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.simulator.models import SimCharacter, SimMove, SimWork


class SimulatorRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def character(self, user_id: uuid.UUID, *, lock: bool = False) -> SimCharacter | None:
        query = select(SimCharacter).where(SimCharacter.user_id == user_id)
        if lock:
            query = query.with_for_update()
        found: SimCharacter | None = await self.session.scalar(query)
        return found

    async def add_character(self, values: dict[str, Any]) -> bool:
        """False when the person already has one, also when two requests race."""
        made = await self.session.scalar(
            insert(SimCharacter)
            .values(**values)
            .on_conflict_do_nothing(index_elements=["user_id"])
            .returning(SimCharacter.id)
        )
        return made is not None

    async def delete_character(self, character: SimCharacter) -> None:
        await self.session.delete(character)

    async def has_move(self, character_id: uuid.UUID, request_id: uuid.UUID) -> bool:
        query = select(SimMove.id).where(
            SimMove.character_id == character_id, SimMove.request_id == request_id
        )
        return await self.session.scalar(query) is not None

    def add_move(self, move: SimMove) -> None:
        self.session.add(move)

    def add_work(self, work: SimWork) -> None:
        self.session.add(work)

    async def works(self, user_id: uuid.UUID, limit: int, offset: int) -> tuple[list[SimWork], int]:
        mine = SimWork.user_id == user_id
        total = await self.session.scalar(select(func.count()).select_from(SimWork).where(mine))
        rows = await self.session.scalars(
            select(SimWork).where(mine).order_by(SimWork.id.desc()).limit(limit).offset(offset)
        )
        return list(rows), total or 0
