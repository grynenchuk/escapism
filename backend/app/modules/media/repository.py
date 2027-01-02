"""Every query on uploaded pictures."""

import uuid
from collections.abc import Sequence
from datetime import datetime
from typing import Any

from sqlalchemy import delete, exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from app.modules.media.models import Media, MediaPurpose
from app.modules.users.models import User


class MediaRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get(self, media_id: uuid.UUID) -> Media | None:
        return await self.session.get(Media, media_id)

    async def get_free(self, media_id: uuid.UUID) -> Media | None:
        """Locked for a change, or None while another request is changing it."""
        found: Media | None = await self.session.scalar(
            select(Media).where(Media.id == media_id).with_for_update(skip_locked=True),
            execution_options={"populate_existing": True},
        )
        return found

    async def many(self, ids: Sequence[uuid.UUID]) -> list[Media]:
        if not ids:
            return []
        rows = await self.session.scalars(select(Media).where(Media.id.in_(ids)))
        return list(rows)

    async def uploads_since(
        self, owner_id: uuid.UUID, since: datetime, *, video: bool = False, messages: bool = False
    ) -> int:
        """Locks the account, so that uploads arriving together are counted one after another."""
        await self.session.execute(select(User.id).where(User.id == owner_id).with_for_update())
        # What is sent in conversations is counted apart: talking must not use up the room for posts.
        sent = Media.purpose == MediaPurpose.MESSAGE
        query = select(func.count()).where(
            Media.owner_id == owner_id, Media.created_at > since, sent if messages else ~sent
        )
        if video:
            query = query.where(Media.content_type.startswith("video/"))
        return await self.session.scalar(query) or 0

    async def orphans(
        self, before: datetime, referenced: Sequence[InstrumentedAttribute[Any]], limit: int
    ) -> list[Media]:
        query = select(Media).where(Media.created_at < before)
        for column in referenced:
            query = query.where(~exists(select(column).where(column == Media.id)))
        rows = await self.session.scalars(query.limit(limit).with_for_update(skip_locked=True))
        return list(rows)

    async def add(self, row: Media) -> None:
        self.session.add(row)
        await self.session.flush()

    async def remove(self, ids: Sequence[uuid.UUID]) -> None:
        if ids:
            await self.session.execute(delete(Media).where(Media.id.in_(ids)))
