"""Every query about items, inventories, pictures and what people wear."""

import uuid
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.shop.models import InventoryItem, ShopItem, ShopMedia
from app.modules.users.models import Profile


class ShopRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def items(self) -> Sequence[ShopItem]:
        query = select(ShopItem).order_by(ShopItem.category, ShopItem.position, ShopItem.name)
        return (await self.session.scalars(query)).all()

    async def item(self, item_id: uuid.UUID, lock: bool = False) -> ShopItem | None:
        query = select(ShopItem).where(ShopItem.id == item_id)
        if lock:
            # Shared: buyers do not wait for each other, only for an administrator changing the item.
            query = query.with_for_update(read=True).execution_options(populate_existing=True)
        return (await self.session.scalars(query)).first()

    async def by_slugs(self, slugs: Sequence[str]) -> Sequence[ShopItem]:
        return (await self.session.scalars(select(ShopItem).where(ShopItem.slug.in_(slugs)))).all()

    async def slug_taken(self, slug: str) -> bool:
        return await self.session.scalar(select(ShopItem.id).where(ShopItem.slug == slug)) is not None

    async def unlocked_by(self, rule: str) -> Sequence[ShopItem]:
        query = (
            select(ShopItem)
            .where(ShopItem.unlock_rule == rule, ShopItem.is_active.is_(True))
            .order_by(ShopItem.position, ShopItem.name)
        )
        return (await self.session.scalars(query)).all()

    def add(self, row: ShopItem | ShopMedia) -> None:
        self.session.add(row)

    async def owned_ids(self, user_id: uuid.UUID) -> set[uuid.UUID]:
        query = select(InventoryItem.item_id).where(InventoryItem.user_id == user_id)
        return set(await self.session.scalars(query))

    async def give(self, user_id: uuid.UUID, item_id: uuid.UUID, source: str, price: int) -> bool:
        """False if the person already has it."""
        result = await self.session.execute(
            insert(InventoryItem)
            .values(user_id=user_id, item_id=item_id, source=source, price_paid=price)
            .on_conflict_do_nothing()
            .returning(InventoryItem.item_id)
        )
        return result.first() is not None

    async def owners(self, item_id: uuid.UUID) -> int:
        query = select(func.count()).where(InventoryItem.item_id == item_id)
        return await self.session.scalar(query) or 0

    async def owner_counts(self) -> dict[uuid.UUID, int]:
        rows = await self.session.execute(
            select(InventoryItem.item_id, func.count()).group_by(InventoryItem.item_id)
        )
        return {item_id: count for item_id, count in rows.all()}

    async def lock_profile(self, user_id: uuid.UUID) -> Profile:
        query = (
            select(Profile)
            .where(Profile.user_id == user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return (await self.session.scalars(query)).one()

    async def media(self, media_id: uuid.UUID) -> ShopMedia | None:
        return await self.session.get(ShopMedia, media_id)

    async def remove_media(self, media_id: uuid.UUID) -> None:
        if row := await self.media(media_id):
            await self.session.delete(row)
