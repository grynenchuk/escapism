"""The shop, inventories and what people wear. Prices and ownership are decided here, never by the client."""

import secrets
import uuid
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.modules.achievements.signals import touched
from app.modules.audit import service as audit
from app.modules.shop import designs
from app.modules.shop.models import Access, Category, ItemSource, ShopItem, ShopMedia
from app.modules.shop.repository import ShopRepository
from app.modules.shop.schemas import (
    AdminItemOut,
    AppearanceOut,
    DesignOut,
    ItemCreate,
    ItemOut,
    ItemUpdate,
    PurchaseOut,
    ShopOut,
)
from app.modules.users import service as users
from app.modules.users.appearance import PREMIUM_PREFIX, is_premium, worn
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind

MAX_PREVIEW = 512 * 1024
# Categories no longer offered or shown. Items and what people own stay in the database.
RETIRED = {Category.ICON}
# Shown and worn by those who have them, but no longer sold, given or advertised.
CLOSED = {Category.BADGE}
# Except the badges of the first Escapism: people asked for those back.
OLD_BADGES = "old-badge-"


def _closed(item: ShopItem) -> bool:
    return item.category in CLOSED and not item.slug.startswith(OLD_BADGES)


def on_sale(item: ShopItem, now: datetime) -> bool:
    """Whether the item can be got today."""
    return (
        item.is_active
        and not _closed(item)
        and (item.available_from is None or item.available_from <= now)
        and (item.available_until is None or now < item.available_until)
    )


def _owns(item: ShopItem, owned: set[uuid.UUID], premium: bool) -> bool:
    """Whether the person may wear it now."""
    if item.access == Access.PREMIUM:
        return premium and item.is_active
    return item.id in owned or (item.access == Access.FREE and item.is_active)


async def catalogue(session: AsyncSession, user: User) -> ShopOut:
    """Everything that can be got now, and everything the person already has."""
    repository = ShopRepository(session)
    owned = await repository.owned_ids(user.id)
    now = datetime.now(UTC)
    premium = is_premium(user.profile.premium_until)
    wearing = worn(user.profile.appearance, user.profile.premium_until)
    items = [
        ItemOut.of(
            item,
            owned=_owns(item, owned, premium),
            equipped=wearing.get(item.category) == item.slug,
        )
        for item in await repository.items()
        if item.category not in RETIRED and (item.id in owned or on_sale(item, now))
    ]
    return ShopOut(balance=await wallet.balance(session, user.id), items=items)


async def all_designs(session: AsyncSession) -> list[DesignOut]:
    """How every item looks, including ones no longer sold: their owners still wear them."""
    items = await ShopRepository(session).items()
    return [DesignOut.of(item) for item in items if item.category not in RETIRED]


async def purchase(session: AsyncSession, user: User, item_id: uuid.UUID, expected_price: int) -> PurchaseOut:
    """Takes the price and hands over the item in one transaction. Buying twice charges once."""
    repository = ShopRepository(session)
    item = await repository.item(item_id, lock=True)
    if item is None or item.category in RETIRED:
        raise NotFound("Такого товару немає.")
    free = item.access == Access.FREE and item.is_active
    if free or item.id in await repository.owned_ids(user.id):
        return PurchaseOut(balance=await wallet.balance(session, user.id), charged=0)
    if item.access == Access.PREMIUM:
        raise Forbidden("Цей предмет відкривається з Преміумом.", "premium_required")
    if not on_sale(item, datetime.now(UTC)):
        raise Conflict("Цей товар зараз не продається.", "not_on_sale")
    if item.access == Access.EXCLUSIVE:
        raise Forbidden("Цей предмет не продається: його можна лише здобути.", "exclusive")
    if item.price != expected_price:
        # The person agreed to another price; they are asked again.
        raise Conflict("Ціна змінилася. Перевір її та спробуй ще раз.", "price_changed")

    _, new = await wallet.apply(
        session,
        user.id,
        -item.price,
        TransactionKind.PURCHASE,
        "purchase",
        f"purchase:{item.id}",
        item.name,
    )
    # The wallet is now locked, so a parallel purchase of the same item has either finished or not begun.
    await repository.give(user.id, item.id, ItemSource.PURCHASE, item.price)
    await touched(session, user.id)
    await session.commit()
    return PurchaseOut(balance=await wallet.balance(session, user.id), charged=item.price if new else 0)


async def wear(session: AsyncSession, user: User, slots: dict[Category, str | None]) -> AppearanceOut:
    """Puts items on or takes them off (null). Either every change is allowed or none is made."""
    if Category.STORY in slots:
        raise Invalid("Речі для історій обирають у редакторі історії.", "not_worn")
    repository = ShopRepository(session)
    profile = await repository.lock_profile(user.id)
    wanted = [slug for slug in slots.values() if slug]
    found = {item.slug: item for item in await repository.by_slugs(wanted)}
    owned = await repository.owned_ids(user.id)
    appearance = dict(profile.appearance)
    for category, slug in slots.items():
        if slug is None:
            appearance.pop(category, None)
            continue
        item = found.get(slug)
        if item is None or item.category != category or category in RETIRED:
            raise NotFound("Такого предмета немає.")
        if not _owns(item, owned, is_premium(profile.premium_until)):
            if item.access == Access.PREMIUM:
                raise Forbidden("Цей предмет відкривається з Преміумом.", "premium_required")
            raise Forbidden("Спершу здобудь цей предмет.", "not_owned")
        appearance[category] = slug
    profile.appearance = appearance
    await session.commit()
    return AppearanceOut(appearance=appearance)


async def not_owned(session: AsyncSession, user: User, slugs: set[str]) -> list[str]:
    """Which of these things the person may not use, by their names."""
    if not slugs:
        return []
    repository = ShopRepository(session)
    owned = await repository.owned_ids(user.id)
    premium = is_premium(user.profile.premium_until)
    return [item.name for item in await repository.by_slugs(list(slugs)) if not _owns(item, owned, premium)]


async def reset(session: AsyncSession, user: User) -> AppearanceOut:
    profile = await ShopRepository(session).lock_profile(user.id)
    # The person's own picture is not an item of the shop, so taking everything off leaves it.
    kept = {slot: value for slot, value in profile.appearance.items() if slot == "photo"}
    profile.appearance = kept
    await session.commit()
    return AppearanceOut(appearance=kept)


# Items won or earned


async def unlockable(session: AsyncSession, rule: str) -> list[str]:
    items = await ShopRepository(session).unlocked_by(rule)
    return [item.name for item in items if item.category not in RETIRED and not _closed(item)]


async def unlock(session: AsyncSession, user_id: uuid.UUID, rule: str) -> list[str]:
    """Gives the items tied to this rule that the person does not have yet. The caller commits."""
    repository = ShopRepository(session)
    now = datetime.now(UTC)
    return [
        item.name
        for item in await repository.unlocked_by(rule)
        if item.category not in RETIRED
        and on_sale(item, now)
        and await repository.give(user_id, item.id, ItemSource.REWARD, 0)
    ]


async def unlock_one(session: AsyncSession, user_id: uuid.UUID, rule: str) -> str | None:
    """Gives one item tied to this rule that the person does not have yet, chosen at random. The caller
    commits. None when they already have them all."""
    repository = ShopRepository(session)
    now = datetime.now(UTC)
    owned = await repository.owned_ids(user_id)
    missing = [
        item
        for item in await repository.unlocked_by(rule)
        if item.category not in RETIRED and on_sale(item, now) and item.id not in owned
    ]
    if not missing:
        return None
    item = missing[secrets.randbelow(len(missing))]
    await repository.give(user_id, item.id, ItemSource.REWARD, 0)
    return item.name


# Pictures


async def media(session: AsyncSession, media_id: uuid.UUID) -> ShopMedia:
    found = await ShopRepository(session).media(media_id)
    if found is None:
        raise NotFound("Зображення не знайдено.")
    return found


def image_type(data: bytes) -> str | None:
    """Read from the content, because the header a browser sends can say anything."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


# Administration


def _manager(actor: User) -> None:
    require(permissions_of(actor), Permission.ECONOMY_MANAGE)


async def manage_items(session: AsyncSession, actor: User) -> list[AdminItemOut]:
    _manager(actor)
    repository = ShopRepository(session)
    owners = await repository.owner_counts()
    return [AdminItemOut.of_admin(item, owners.get(item.id, 0)) for item in await repository.items()]


def _check_terms(item: ShopItem) -> None:
    if item.access == Access.PAID and item.price <= 0:
        raise Invalid("Платний товар потребує ціни.", "bad_price")
    if item.access != Access.PAID and item.price != 0:
        raise Invalid("Ціна є лише в платних товарів.", "bad_price")
    if (item.access == Access.PREMIUM) != item.slug.startswith(PREMIUM_PREFIX):
        message = f"Код преміум-предмета, і лише його, починається з «{PREMIUM_PREFIX}»."
        raise Invalid(message, "bad_premium_slug")
    if item.available_from and item.available_until and item.available_from >= item.available_until:
        raise Invalid("Кінець продажу має бути пізніше за початок.", "bad_window")


async def create_item(session: AsyncSession, actor: User, body: ItemCreate) -> AdminItemOut:
    _manager(actor)
    repository = ShopRepository(session)
    if await repository.slug_taken(body.slug):
        raise Conflict("Товар із таким кодом уже є.", "slug_taken")
    fields = body.model_dump()
    fields["value"] = designs.check(body.category, body.value)
    item = ShopItem(id=uuid.uuid4(), **fields)
    _check_terms(item)
    repository.add(item)
    audit.record(
        session,
        actor,
        "shop.item_create",
        "shop_item",
        item.id,
        item.name,
        price=item.price,
        access=item.access,
    )
    try:
        await session.commit()
    except IntegrityError as error:
        raise Conflict("Товар із таким кодом уже є.", "slug_taken") from error
    await session.refresh(item)
    return AdminItemOut.of_admin(item, 0)


async def update_item(
    session: AsyncSession, actor: User, item_id: uuid.UUID, body: ItemUpdate
) -> AdminItemOut:
    """Changes what is sent; `available_from`, `available_until` and `unlock_rule` can be cleared."""
    _manager(actor)
    repository = ShopRepository(session)
    item = await repository.item(item_id)
    if item is None:
        raise NotFound("Такого товару немає.")
    clearable = {"available_from", "available_until", "unlock_rule"}
    changes = {
        name: value
        for name, value in body.model_dump(exclude_unset=True).items()
        if value is not None or name in clearable
    }
    if "value" in changes:
        changes["value"] = designs.check(Category(item.category), changes["value"])
    before = {name: getattr(item, name) for name in changes}
    for name, value in changes.items():
        setattr(item, name, value)
    _check_terms(item)
    details = {
        name: {"from": _plain(before[name]), "to": _plain(value)}
        for name, value in changes.items()
        if before[name] != value
    }
    if details:
        audit.record(session, actor, "shop.item_update", "shop_item", item.id, item.name, **details)
    await session.commit()
    await session.refresh(item)
    return AdminItemOut.of_admin(item, await repository.owners(item.id))


def _plain(value: object) -> object:
    return value.isoformat() if isinstance(value, datetime) else value


async def set_preview(session: AsyncSession, actor: User, item_id: uuid.UUID, data: bytes) -> AdminItemOut:
    _manager(actor)
    repository = ShopRepository(session)
    item = await repository.item(item_id)
    if item is None:
        raise NotFound("Такого товару немає.")
    if not data or len(data) > MAX_PREVIEW:
        raise Invalid("Зображення має бути до 512 КБ.", "bad_image")
    content_type = image_type(data)
    if content_type is None:
        raise Invalid("Підходять лише PNG, JPEG або WEBP.", "bad_image")
    picture = ShopMedia(id=uuid.uuid4(), content_type=content_type, data=data)
    repository.add(picture)
    await session.flush()
    old, item.preview_id = item.preview_id, picture.id
    await session.flush()
    if old:
        await repository.remove_media(old)
    audit.record(session, actor, "shop.item_preview", "shop_item", item.id, item.name, bytes=len(data))
    await session.commit()
    await session.refresh(item)
    return AdminItemOut.of_admin(item, await repository.owners(item.id))


async def grant_item(session: AsyncSession, actor: User, item_id: uuid.UUID, user_id: uuid.UUID) -> None:
    _manager(actor)
    repository = ShopRepository(session)
    item = await repository.item(item_id)
    target = await users.get(session, user_id)
    if item is None or target is None:
        raise NotFound("Товар або користувача не знайдено.")
    if target.id == actor.id:
        raise Forbidden("Собі видати предмет не можна: попроси іншого адміністратора.", "self")
    if item.access == Access.PREMIUM:
        raise Conflict("Преміум-предмети не видаються: вони діють разом із Преміумом.", "premium_item")
    if await repository.give(target.id, item.id, ItemSource.GRANT, 0):
        audit.record(
            session, actor, "shop.item_grant", "user", target.id, target.profile.alias, item=item.slug
        )
    await session.commit()
