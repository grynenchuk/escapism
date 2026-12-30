"""Where the bytes live. A directory on a volume or an object store replaces this class alone."""

from typing import Protocol

from sqlalchemy import LargeBinary, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.media.models import MediaBlob


class Storage(Protocol):
    async def put(self, key: str, data: bytes) -> None: ...

    async def get(self, key: str) -> bytes | None: ...

    async def part(self, key: str, start: int, length: int) -> bytes | None: ...

    async def delete(self, keys: list[str]) -> None: ...


class DatabaseStorage:
    """Writes are part of the caller's transaction."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def put(self, key: str, data: bytes) -> None:
        self.session.add(MediaBlob(key=key, data=data))
        await self.session.flush()

    async def get(self, key: str) -> bytes | None:
        data: bytes | None = await self.session.scalar(select(MediaBlob.data).where(MediaBlob.key == key))
        return data

    async def part(self, key: str, start: int, length: int) -> bytes | None:
        """A piece of the file. The database reads only the pages it needs, so a piece of a long video costs
        as much as a small picture."""
        piece = func.substring(MediaBlob.data, start + 1, length, type_=LargeBinary)
        data: bytes | None = await self.session.scalar(select(piece).where(MediaBlob.key == key))
        return data

    async def delete(self, keys: list[str]) -> None:
        if keys:
            await self.session.execute(delete(MediaBlob).where(MediaBlob.key.in_(keys)))
