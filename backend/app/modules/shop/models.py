"""The cosmetic items on sale, who owns which, and their preview pictures. Rules live in the service."""

import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base, one_of


class Category(StrEnum):
    """One thing of each category can be worn at a time."""

    THEME = "theme"
    ACCENT = "accent"
    FONT = "font"
    STYLE = "style"  # the shape of the pages: corners, lines, shadows
    BACKGROUND = "background"
    BADGE = "badge"
    FRAME = "frame"
    ICON = "icon"
    COVER = "cover"
    EFFECT = "effect"
    PAPER = "paper"  # the sheet a person writes on, on their own screen
    AVATAR = "avatar"  # the picture shown instead of initials
    BOOKPLATE = "bookplate"  # an ex libris with the person's name, on their profile
    STORY = "story"  # a face, a background or a frame for one's stories; chosen in the editor, never worn


class Access(StrEnum):
    FREE = "free"  # everyone has it
    PAID = "paid"  # bought with Sparks
    EXCLUSIVE = "exclusive"  # never sold: won, earned or granted
    PREMIUM = "premium"  # anyone with Premium may wear it, while it lasts


class Rarity(StrEnum):
    COMMON = "common"
    RARE = "rare"
    EPIC = "epic"
    LEGENDARY = "legendary"
    MYTHIC = "mythic"


class ItemSource(StrEnum):
    PURCHASE = "purchase"
    REWARD = "reward"
    GRANT = "grant"


class ShopMedia(Base):
    """A small picture uploaded by an administrator. Kept in the database: there is no file storage yet."""

    __tablename__ = "shop_media"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    content_type: Mapped[str] = mapped_column(String(20))
    data: Mapped[bytes] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ShopItem(Base):
    """An item is switched off rather than deleted, so what people own never disappears."""

    __tablename__ = "shop_items"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(60), unique=True)
    category: Mapped[str] = mapped_column(String(12))
    name: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(String(300), default="", server_default="")
    access: Mapped[str] = mapped_column(String(10))
    price: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    rarity: Mapped[str] = mapped_column(String(10), default=Rarity.COMMON, server_default="common")
    # What the item looks like; its shape depends on the category and is checked in designs.py.
    value: Mapped[dict[str, Any]] = mapped_column(JSONB)
    preview_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("shop_media.id", ondelete="SET NULL"), index=True
    )
    # For exclusive items: the achievement, streak or lottery that gives it.
    unlock_rule: Mapped[str | None] = mapped_column(String(40))
    is_active: Mapped[bool] = mapped_column(default=True, server_default=text("true"))
    available_from: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    available_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (
        CheckConstraint(one_of("category", Category), name="category"),
        CheckConstraint(one_of("access", Access), name="access"),
        CheckConstraint(one_of("rarity", Rarity), name="rarity"),
        CheckConstraint("(access = 'paid' and price > 0) or (access <> 'paid' and price = 0)", name="price"),
        Index("ix_shop_items_category", "category", "position"),
    )


class InventoryItem(Base):
    __tablename__ = "inventory_items"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    item_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("shop_items.id", ondelete="RESTRICT"), primary_key=True
    )
    source: Mapped[str] = mapped_column(String(10))
    price_paid: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    acquired_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(one_of("source", ItemSource), name="source"),
        Index("ix_inventory_items_item", "item_id"),
    )
