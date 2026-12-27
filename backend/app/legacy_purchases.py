"""What people bought or won on the old site and still had: Premium until its own date, and badges.

Can be run again: Premium is only ever moved forward to the date it should have, and a badge is given once.
"""

import re
import uuid
from collections import Counter
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.legacy_dump import Row, moment
from app.modules.audit import service as audit
from app.modules.shop.models import InventoryItem, ItemSource, ShopItem
from app.modules.users.models import Profile
from app.modules.wallet import service as wallet

TABLES = (
    "public.esc_premium_memberships",
    "public.esc_badge_purchases",
    "public.esc_badge_equipped",
    "public.esc_random_badge_orders",
    "public.esc_spark_roulette_spins",
)


def premium_end(old_end: datetime, bought: Iterable[tuple[datetime, int]]) -> datetime:
    """The end Premium would have, had the old term been here when the new days (date, count) were bought."""
    end = old_end
    for at, days in sorted(bought):
        end = max(end, at) + timedelta(days=days)
    return end


def badge_slug(number: str | None) -> str:
    return f"old-badge-{number}"


def _list_price(number: int) -> int:
    return 300 if number < 100 else 500 if number < 200 else 1000


async def _premium(session: AsyncSession, rows: list[Row], count: Counter[str]) -> None:
    bought: dict[uuid.UUID, list[tuple[datetime, int]]] = {}
    for sale in await wallet.purchases(session, "premium"):
        if days := re.search(r"\d+", sale.note):
            bought.setdefault(sale.user_id, []).append((sale.created_at, int(days[0])))
    for row in rows:
        user_id, old_end = uuid.UUID(str(row["user_id"])), moment(row["active_until"])
        query = select(Profile).where(Profile.user_id == user_id).with_for_update()
        profile = await session.scalar(query)
        if profile is None or old_end is None:
            count["premium without an account"] += 1
            continue
        end, before = premium_end(old_end, bought.get(user_id, [])), profile.premium_until
        # A term that is over by now has nothing left to give back.
        if end <= datetime.now(UTC) or (before is not None and before >= end):
            continue
        profile.premium_until = end
        audit.record(
            session,
            None,
            "premium.restore",
            "user",
            user_id,
            profile.alias,
            **{"from": before.isoformat() if before else None, "to": end.isoformat()},
        )
        count["premium terms"] += 1


async def _badges(session: AsyncSession, tables: dict[str, list[Row]], count: Counter[str]) -> None:
    items = {
        slug: item_id
        for slug, item_id in await session.execute(
            select(ShopItem.slug, ShopItem.id).where(ShopItem.slug.startswith("old-badge-"))
        )
    }
    profiles = {profile.user_id: profile for profile in await session.scalars(select(Profile))}
    owned = {
        (user_id, item_id)
        for user_id, item_id in await session.execute(select(InventoryItem.user_id, InventoryItem.item_id))
    }
    won = {
        (row["user_id"], row["badge_id"])
        for row in tables["public.esc_spark_roulette_spins"]
        if row["badge_id"]
    }
    paid = {
        (row["user_id"], row["badge_id"]): int(str(row["price"]))
        for row in tables["public.esc_random_badge_orders"]
    }
    given: set[tuple[uuid.UUID, uuid.UUID]] = set()
    for row in tables["public.esc_badge_purchases"]:
        user_id, item_id = uuid.UUID(str(row["user_id"])), items.get(badge_slug(row["badge_id"]))
        if item_id is None or user_id not in profiles:
            count["badges without a place"] += 1
            continue
        if (user_id, item_id) in owned:
            continue
        key = (row["user_id"], row["badge_id"])
        reward = key in won
        session.add(
            InventoryItem(
                user_id=user_id,
                item_id=item_id,
                source=ItemSource.REWARD if reward else ItemSource.PURCHASE,
                price_paid=0 if reward else paid.get(key, _list_price(int(str(row["badge_id"])))),
                acquired_at=moment(row["purchased_at"]),
            )
        )
        given.add((user_id, item_id))
        count["badges"] += 1
    for row in tables["public.esc_badge_equipped"]:
        user_id, slug = uuid.UUID(str(row["user_id"])), badge_slug(row["badge_id"])
        # Only together with the badge: whoever takes it off here later keeps it off.
        if (user_id, items.get(slug)) not in given or "badge" in (profiles[user_id].appearance or {}):
            continue
        profiles[user_id].appearance = {**(profiles[user_id].appearance or {}), "badge": slug}
        count["badges worn"] += 1


async def load(session: AsyncSession, tables: dict[str, list[Row]]) -> Counter[str]:
    """Writes into the session. The caller commits or rolls back."""
    count: Counter[str] = Counter()
    await _premium(session, tables["public.esc_premium_memberships"], count)
    await _badges(session, tables, count)
    await session.flush()
    return count
