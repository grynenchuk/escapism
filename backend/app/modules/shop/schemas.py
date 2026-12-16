"""API shapes of the shop."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import AwareDatetime, Field

from app.api.schemas import In
from app.modules.shop.models import Access, Category, Rarity, ShopItem

SLUG = r"^[a-z0-9][a-z0-9-]{2,59}$"


def preview_url(item: ShopItem) -> str | None:
    return f"/api/v1/shop/media/{item.preview_id}" if item.preview_id else None


class DesignOut(In):
    slug: str
    category: Category
    name: str
    value: dict[str, Any]
    preview_url: str | None

    @classmethod
    def of(cls, item: ShopItem) -> "DesignOut":
        return cls(
            slug=item.slug,
            category=Category(item.category),
            name=item.name,
            value=item.value,
            preview_url=preview_url(item),
        )


class ItemOut(DesignOut):
    id: uuid.UUID
    description: str
    access: Access
    price: int
    rarity: Rarity
    unlock_rule: str | None
    available_until: datetime | None
    created_at: datetime
    position: int
    owned: bool
    equipped: bool

    @classmethod
    def of(cls, item: ShopItem, owned: bool = False, equipped: bool = False) -> "ItemOut":
        return cls(
            slug=item.slug,
            category=Category(item.category),
            name=item.name,
            value=item.value,
            preview_url=preview_url(item),
            id=item.id,
            description=item.description,
            access=Access(item.access),
            price=item.price,
            rarity=Rarity(item.rarity),
            unlock_rule=item.unlock_rule,
            available_until=item.available_until,
            created_at=item.created_at,
            position=item.position,
            owned=owned,
            equipped=equipped,
        )


class AdminItemOut(ItemOut):
    is_active: bool
    available_from: datetime | None
    owners: int

    @classmethod
    def of_admin(cls, item: ShopItem, owners: int) -> "AdminItemOut":
        return cls(
            **ItemOut.of(item).model_dump(),
            is_active=item.is_active,
            available_from=item.available_from,
            owners=owners,
        )


class ShopOut(In):
    balance: int
    items: list[ItemOut]


class Purchase(In):
    # The price the person saw. It is only compared: the server charges its own.
    expected_price: int = Field(ge=0)


class PurchaseOut(In):
    balance: int
    charged: int


class Wear(In):
    # Category to item slug; null takes the item off. Categories not named stay as they are.
    slots: dict[Category, str | None]


class AppearanceOut(In):
    appearance: dict[str, str]


class ItemCreate(In):
    slug: str = Field(pattern=SLUG)
    category: Category
    name: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=300)
    access: Access
    price: int = Field(default=0, ge=0, le=1_000_000)
    rarity: Rarity = Rarity.COMMON
    value: dict[str, Any]
    unlock_rule: str | None = Field(default=None, max_length=40)
    is_active: bool = True
    available_from: AwareDatetime | None = None
    available_until: AwareDatetime | None = None
    position: int = Field(default=0, ge=0, le=10_000)


class ItemUpdate(In):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=300)
    access: Access | None = None
    price: int | None = Field(default=None, ge=0, le=1_000_000)
    rarity: Rarity | None = None
    value: dict[str, Any] | None = None
    unlock_rule: str | None = Field(default=None, max_length=40)
    is_active: bool | None = None
    available_from: AwareDatetime | None = None
    available_until: AwareDatetime | None = None
    position: int | None = Field(default=None, ge=0, le=10_000)


class Grant(In):
    user_id: uuid.UUID
