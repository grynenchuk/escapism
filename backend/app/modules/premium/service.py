"""Premium and promotion, both bought with Sparks. Prices and terms are decided here.

Every purchase takes the wallet's lock first (see wallet.service.apply), so two requests of one person
cannot both pass a limit or be charged twice.
"""

import re
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.modules.premium.models import Promotion
from app.modules.premium.repository import PromotionRepository
from app.modules.premium.schemas import (
    BuyPremium,
    PlanCode,
    PlanOut,
    PremiumChronicle,
    PremiumClub,
    PremiumLevel,
    PremiumMember,
    PremiumOut,
    PremiumPeriod,
    PremiumView,
    Promote,
    PromotedOut,
    PromotionOut,
    PromotionPlanOut,
    PromotionsOut,
    PromotionTarget,
)
from app.modules.publications import service as publications
from app.modules.social import posts
from app.modules.users import service as users
from app.modules.users.appearance import is_premium
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind, WalletTransaction
from app.modules.wallet.repository import WalletRepository

# Days and price in Sparks.
PLANS: dict[PlanCode, tuple[int, int]] = {
    PlanCode.WEEK: (7, 700),
    PlanCode.MONTH: (30, 1400),
    PlanCode.SEASON: (90, 3500),
}
# Hours and price in Sparks, without Premium.
PROMOTION_PRICES = {6: 200, 12: 500, 24: 1000}
PREMIUM_DISCOUNT = 40  # percent
FREE_HOURS = 6
FREE_EVERY = timedelta(days=15)
# Promotions running at once, without Premium and with it.
MAX_ACTIVE = 3
PREMIUM_MAX_ACTIVE = 5
# How many are shown at once.
SHOWN_POSTS = 30
SHOWN_WORKS = 30
# Days of unbroken Premium that earn a level in the administration's list.
REGULAR_DAYS = 90
LEGEND_DAYS = 180
# How soon Premium has to end to be listed as fading.
FADING_WITHIN = timedelta(days=7)


def price_of(hours: int, premium: bool) -> int:
    full = PROMOTION_PRICES[hours]
    return full * (100 - PREMIUM_DISCOUNT) // 100 if premium else full


# Premium


async def state(session: AsyncSession, user: User) -> PremiumOut:
    until = user.profile.premium_until
    return PremiumOut(
        active=is_premium(until),
        until=until if is_premium(until) else None,
        balance=await wallet.balance(session, user.id),
        plans=[PlanOut(code=code, days=days, price=price) for code, (days, price) in PLANS.items()],
    )


async def buy(session: AsyncSession, user: User, body: BuyPremium) -> PremiumOut:
    """Takes the price and adds the days, after whatever is left. Repeating the request changes nothing."""
    days, price = PLANS[body.plan]
    if body.expected_price != price:
        raise Conflict("Ціна змінилася. Перевір її та спробуй ще раз.", "price_changed")
    row, new = await wallet.apply(
        session,
        user.id,
        -price,
        TransactionKind.PURCHASE,
        "premium",
        f"premium:{body.request_id}",
        f"Преміум на {days} днів",
    )
    if not new and row.amount != -price:
        raise Conflict("Цей запит уже виконано з іншим тарифом.", "request_reused")
    # Read again under a lock: the profile loaded with the session may be out of date.
    profile = await users.lock_profile(session, user.id)
    if new:
        now = datetime.now(UTC)
        start = profile.premium_until if is_premium(profile.premium_until) else now
        profile.premium_until = (start or now) + timedelta(days=days)
    await session.commit()
    return await state(session, user)


# Who buys Premium, for the administration. Read from the wallet's history: nothing is stored twice.


def _periods(rows: Sequence[WalletTransaction]) -> list[PremiumPeriod]:
    """One person's purchases, oldest first, laid end to end as `buy` adds them."""
    periods: list[PremiumPeriod] = []
    end: datetime | None = None
    for row in rows:
        # The note is written by `buy`. It keeps the term sold, even if the plans change later.
        found = re.search(r"\d+", row.note)
        if found is None:
            continue
        days = int(found[0])
        lapsed = end is not None and row.created_at > end
        start = row.created_at if end is None or lapsed else end
        gap = (row.created_at - end).days if end is not None and lapsed else 0
        end = start + timedelta(days=days)
        periods.append(
            PremiumPeriod(
                bought_at=row.created_at,
                days=days,
                price=-row.amount,
                starts_at=start,
                ends_at=end,
                gap_days=gap,
            )
        )
    return periods


def _streak(periods: list[PremiumPeriod]) -> int:
    """Days in the newest run of periods with no break between them."""
    start = periods[-1].starts_at
    for before, after in zip(reversed(periods[:-1]), reversed(periods[1:]), strict=True):
        if before.ends_at != after.starts_at:
            break
        start = before.starts_at
    return (periods[-1].ends_at - start).days


def _level(streak: int) -> PremiumLevel:
    if streak >= LEGEND_DAYS:
        return PremiumLevel.LEGEND
    return PremiumLevel.REGULAR if streak >= REGULAR_DAYS else PremiumLevel.NEWCOMER


async def club(session: AsyncSession, actor: User, view: PremiumView, limit: int, offset: int) -> PremiumClub:
    require(permissions_of(actor), Permission.ECONOMY_MANAGE)
    bought: dict[uuid.UUID, list[WalletTransaction]] = {}
    # Every purchase is read and counted here; move the counting into SQL if there come to be very many.
    for row in await wallet.purchases(session, "premium"):
        bought.setdefault(row.user_id, []).append(row)
    profiles = await users.profiles(session, list(bought))
    balances = await wallet.balances(session, list(bought))
    prices = dict(PLANS.values())
    now = datetime.now(UTC)

    members: list[PremiumMember] = []
    for user_id, rows in bought.items():
        periods = _periods(rows)
        if not periods:
            continue
        until = profiles[user_id].premium_until
        active = is_premium(until)
        streak = _streak(periods) if active else 0
        balance = balances.get(user_id, 0)
        members.append(
            PremiumMember(
                user_id=user_id,
                alias=profiles[user_id].alias,
                purchases=len(periods),
                spent=sum(period.price for period in periods),
                streak_days=streak,
                level=_level(streak) if active else None,
                last_plan_days=periods[-1].days,
                until=until,
                active=active,
                balance=balance,
                short=max(0, prices.get(periods[-1].days, periods[-1].price) - balance),
            )
        )

    returning = [member for member in members if member.purchases > 1]
    fading = [m for m in returning if m.active and m.until and m.until - now <= FADING_WITHIN]
    if view == PremiumView.FADING:
        chosen = sorted(fading, key=lambda m: (m.until or now, m.alias))
    else:
        chosen = sorted(returning, key=lambda m: (-m.streak_days, -m.purchases, m.alias))
    return PremiumClub(
        buyers=len(members),
        active=sum(member.active for member in members),
        returning=len(returning),
        fading=len(fading),
        spent=sum(member.spent for member in members),
        items=chosen[offset : offset + limit],
        total=len(chosen),
    )


async def chronicle(session: AsyncSession, actor: User, user_id: uuid.UUID) -> PremiumChronicle:
    """Every purchase of one person, newest first."""
    require(permissions_of(actor), Permission.ECONOMY_MANAGE)
    target = await users.get(session, user_id)
    if target is None:
        raise NotFound("Користувача не знайдено.")
    until = target.profile.premium_until
    periods = _periods(await wallet.purchases(session, "premium", user_id))
    return PremiumChronicle(until=until, active=is_premium(until), periods=periods[::-1])


# Promotion


async def overview(session: AsyncSession, user: User) -> PromotionsOut:
    repository = PromotionRepository(session)
    now = datetime.now(UTC)
    premium = is_premium(user.profile.premium_until)
    return PromotionsOut(
        balance=await wallet.balance(session, user.id),
        plans=[
            PromotionPlanOut(hours=hours, price=price_of(hours, premium), full_price=full)
            for hours, full in PROMOTION_PRICES.items()
        ],
        free_available=premium and not await repository.used_free_since(user.id, now - FREE_EVERY),
        free_hours=FREE_HOURS,
        max_active=PREMIUM_MAX_ACTIVE if premium else MAX_ACTIVE,
        items=[_out(row, title, now) for row, title in await repository.newest(user.id, 20)],
    )


def _out(row: Promotion, title: str, now: datetime) -> PromotionOut:
    target_id = row.post_id or row.work_id
    assert target_id is not None
    return PromotionOut(
        id=row.id,
        target=PromotionTarget.POST if row.post_id else PromotionTarget.WORK,
        target_id=target_id,
        title=title,
        hours=row.hours,
        price=row.price,
        views=row.views,
        created_at=row.created_at,
        ends_at=row.ends_at,
        active=row.ends_at > now,
    )


async def promote(session: AsyncSession, user: User, body: Promote) -> PromotionsOut:
    """Starts showing one's own public post or work to others, at once."""
    if body.hours not in PROMOTION_PRICES:
        raise Conflict("Такого терміну просування немає.", "bad_duration")
    repository = PromotionRepository(session)
    await WalletRepository(session).lock(user.id)
    if done := await repository.by_request(user.id, body.request_id):
        if (done.post_id, done.work_id, done.hours) != (body.post_id, body.work_id, body.hours):
            raise Conflict("Цей запит уже виконано з іншими умовами.", "request_reused")
        return await overview(session, user)

    # Only what anyone may read: a private community's words must not be shown around.
    if body.post_id is not None and not await posts.promotable(session, user, body.post_id):
        raise NotFound("Просувати можна лише власний опублікований допис, видимий усім.")
    if body.work_id is not None and not await publications.is_public_work_of(session, user, body.work_id):
        raise NotFound("Просувати можна лише власний опублікований твір із відкритим профілем.")

    now = datetime.now(UTC)
    running = await repository.running_of(user.id, now)
    if any((row.post_id, row.work_id) == (body.post_id, body.work_id) for row in running):
        raise Conflict("Це вже просувається.", "already_promoted")
    premium = is_premium((await users.lock_profile(session, user.id)).premium_until)
    most = PREMIUM_MAX_ACTIVE if premium else MAX_ACTIVE
    if len(running) >= most:
        raise Conflict(f"Одночасно можна просувати не більше {most}.", "too_many_promotions")

    free = (
        premium
        and body.hours == FREE_HOURS
        and body.expected_price == 0
        and not await repository.used_free_since(user.id, now - FREE_EVERY)
    )
    price = 0 if free else price_of(body.hours, premium)
    if body.expected_price != price:
        raise Conflict("Ціна змінилася. Перевір її та спробуй ще раз.", "price_changed")
    if price:
        await wallet.apply(
            session,
            user.id,
            -price,
            TransactionKind.PURCHASE,
            "promotion",
            f"promotion:{body.request_id}",
            f"Просування на {body.hours} год",
        )
    await repository.add(
        Promotion(
            user_id=user.id,
            post_id=body.post_id,
            work_id=body.work_id,
            hours=body.hours,
            price=price,
            request_id=body.request_id,
            ends_at=now + timedelta(hours=body.hours),
        )
    )
    await session.commit()
    return await overview(session, user)


async def promoted(session: AsyncSession, viewer: User | None) -> PromotedOut:
    """What is being promoted now. Whatever stopped being public since is silently left out."""
    repository = PromotionRepository(session)
    now = datetime.now(UTC)
    # More than shown, so that hidden ones do not leave the places empty.
    for_posts = await repository.running(now, True, SHOWN_POSTS * 3)
    for_works = await repository.running(now, False, SHOWN_WORKS * 3)
    shown_posts = (
        await posts.public_by_ids(session, [row.post_id for row in for_posts if row.post_id], viewer)
    )[:SHOWN_POSTS]
    shown_works = (
        await publications.public_cards(session, [row.work_id for row in for_works if row.work_id])
    )[:SHOWN_WORKS]

    visible = {post.id for post in shown_posts} | {work.id for work in shown_works}
    seen = [
        row.id
        for row in [*for_posts, *for_works]
        if (row.post_id or row.work_id) in visible and (viewer is None or row.user_id != viewer.id)
    ]
    await repository.count_views(seen)
    await session.commit()
    return PromotedOut(posts=shown_posts, works=shown_works)
