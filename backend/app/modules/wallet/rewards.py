"""Every way to earn Sparks. A new source is one entry here and one call to `award` where it happens.

`award` runs inside the caller's transaction: the reward is saved with the action that earned it, or
not at all. Keys make each action count once; daily limits stop the same action being repeated for gain.
"""

import secrets
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.modules.shop import service as shop
from app.modules.users.models import User
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind
from app.modules.wallet.repository import WalletRepository
from app.modules.wallet.schemas import (
    AchievementOut,
    LotteryOut,
    LotteryPrizeOut,
    RewardsOut,
    RuleOut,
    WalletOut,
    WinOut,
)

# Days are counted where the readers are.
ZONE = ZoneInfo("Europe/Kyiv")


@dataclass(frozen=True)
class Rule:
    title: str
    amount: int
    # How many times a day it pays; None for things that happen once by their nature.
    daily_cap: int | None = None


RULES: dict[str, Rule] = {
    "welcome": Rule("Подарунок за знайомство", 100),
    "daily": Rule("Щоденний візит", 10, 1),
    "streak": Rule("Сім днів поспіль", 40, 1),
    "publication": Rule("Опублікований твір", 25, 2),
    "comment": Rule("Коментар або тема в обговоренні", 3, 5),
    "like_received": Rule("Твій допис уподобали", 2, 15),
    "follower": Rule("Новий підписник", 5, 5),
}
STREAK_DAYS = 7
# Very short remarks do not earn anything.
COMMENT_MIN_LENGTH = 20


@dataclass(frozen=True)
class Achievement:
    title: str
    hint: str
    amount: int
    goal: int
    measure: Callable[[WalletRepository, User], Awaitable[int]]


async def _profile_open(repository: WalletRepository, user: User) -> int:
    return int(user.profile.is_public)


async def _bio(repository: WalletRepository, user: User) -> int:
    return int(bool(user.profile.bio))


async def _works(repository: WalletRepository, user: User) -> int:
    return await repository.published_works(user.id)


async def _posts(repository: WalletRepository, user: User) -> int:
    return await repository.posts(user.id)


async def _likes(repository: WalletRepository, user: User) -> int:
    return await repository.likes_received(user.id)


async def _followers(repository: WalletRepository, user: User) -> int:
    return await repository.followers(user.id)


async def _visits(repository: WalletRepository, user: User) -> int:
    return len(await repository.keys_of(user.id, "daily"))


ACHIEVEMENTS: dict[str, Achievement] = {
    "open_profile": Achievement("Відчинені двері", "Відкрий профіль для читачів", 30, 1, _profile_open),
    "bio": Achievement("Кілька слів про себе", "Додай опис у профілі", 20, 1, _bio),
    "first_work": Achievement("Перший твір", "Опублікуй свій перший твір", 100, 1, _works),
    "five_works": Achievement("Власна полиця", "Опублікуй 5 творів", 200, 5, _works),
    "talker": Achievement("Співрозмовник", "Напиши 10 коментарів або тем", 60, 10, _posts),
    "liked": Achievement("Тебе почули", "Отримай 25 вподобань", 120, 25, _likes),
    "readers": Achievement("Своє коло", "Збери 10 підписників", 150, 10, _followers),
    "regular": Achievement("Постійний гість", "Забери щоденний бонус 30 разів", 250, 30, _visits),
}


@dataclass(frozen=True)
class Prize:
    code: str
    amount: int
    weight: int  # out of 1000
    item: bool = False


# The odds shown to players are these. The lottery is free: nothing can be lost.
PRIZES = (
    Prize("spark3", 3, 350),
    Prize("spark5", 5, 270),
    Prize("spark10", 10, 210),
    Prize("spark20", 20, 110),
    Prize("spark50", 50, 45),
    Prize("spark150", 150, 12),
    Prize("jackpot", 300, 3, item=True),
)


def today() -> date:
    return datetime.now(ZONE).date()


def _midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, ZONE).astimezone(UTC)


async def award(session: AsyncSession, user_id: uuid.UUID, code: str, key: str) -> int:
    """Pays the rule once for this key, within its daily limit. Returns what was paid. The caller commits."""
    rule = RULES[code]
    repository = WalletRepository(session)
    full_key = f"{code}:{key}"
    # Locked first, so two requests cannot both find room under the limit.
    await repository.lock(user_id)
    if await repository.by_key(user_id, full_key):
        return 0
    if rule.daily_cap and await repository.count_since(user_id, code, _midnight(today())) >= rule.daily_cap:
        return 0
    await wallet.apply(session, user_id, rule.amount, TransactionKind.REWARD, code, full_key, rule.title)
    return rule.amount


async def _streak(repository: WalletRepository, user_id: uuid.UUID, day: date) -> tuple[int, bool]:
    """How many days in a row end today (or yesterday, if today is not claimed yet)."""
    days = {key.removeprefix("daily:") for key in await repository.keys_of(user_id, "daily")}
    claimed = day.isoformat() in days
    cursor = day if claimed else day - timedelta(days=1)
    length = 0
    while cursor.isoformat() in days:
        length += 1
        cursor -= timedelta(days=1)
    return length, claimed


async def wallet_overview(session: AsyncSession, user: User) -> WalletOut:
    repository = WalletRepository(session)
    earned, spent = await repository.totals(user.id)
    claimed = await repository.by_key(user.id, f"daily:{today().isoformat()}")
    return WalletOut(
        balance=await repository.balance(user.id),
        earned=earned,
        spent=spent,
        daily_available=claimed is None,
    )


async def overview(session: AsyncSession, user: User) -> RewardsOut:
    repository = WalletRepository(session)
    day = today()
    since = _midnight(day)
    streak, claimed = await _streak(repository, user.id, day)

    taken = {key.removeprefix("achievement:") for key in await repository.keys_of(user.id, "achievement")}
    achievements = []
    for code, item in ACHIEVEMENTS.items():
        progress = item.goal if code in taken else min(await item.measure(repository, user), item.goal)
        achievements.append(
            AchievementOut(
                code=code,
                title=item.title,
                hint=item.hint,
                amount=item.amount,
                goal=item.goal,
                progress=progress,
                claimed=code in taken,
            )
        )

    rules = [
        RuleOut(
            code=code,
            title=rule.title,
            amount=rule.amount,
            daily_cap=rule.daily_cap,
            today=await repository.count_since(user.id, code, since) if rule.daily_cap else 0,
        )
        for code, rule in RULES.items()
        if code != "welcome"
    ]

    draw = await repository.by_key(user.id, f"lottery:{day.isoformat()}")
    jackpot = await shop.unlockable(session, "lottery")
    return RewardsOut(
        balance=await repository.balance(user.id),
        daily_available=not claimed,
        daily_amount=RULES["daily"].amount,
        streak=streak,
        streak_goal=STREAK_DAYS,
        streak_amount=RULES["streak"].amount,
        rules=rules,
        achievements=achievements,
        lottery=LotteryOut(
            available=draw is None,
            won=_win(draw.amount, draw.note) if draw else None,
            prizes=[
                LotteryPrizeOut(
                    code=prize.code,
                    amount=prize.amount,
                    chance=prize.weight / 10,
                    item_name=jackpot[0] if prize.item and jackpot else None,
                )
                for prize in PRIZES
            ],
        ),
        next_reset=_midnight(day + timedelta(days=1)),
    )


def _win(amount: int, note: str) -> WinOut:
    """The note of a lottery row is the prize code, then the name of the item won, if any."""
    code, _, item = note.partition("|")
    return WinOut(code=code, amount=amount, item_name=item or None)


async def claim_daily(session: AsyncSession, user: User) -> int:
    """Today's visit, the welcome gift if it was never given, and the bonus for every seventh day."""
    day = today()
    paid = await award(session, user.id, "welcome", "once")
    paid += await award(session, user.id, "daily", day.isoformat())
    repository = WalletRepository(session)
    streak, claimed = await _streak(repository, user.id, day)
    if claimed and streak % STREAK_DAYS == 0:
        paid += await award(session, user.id, "streak", day.isoformat())
        await shop.unlock(session, user.id, "streak")
    await session.commit()
    return paid


async def claim_achievement(session: AsyncSession, user: User, code: str) -> int:
    item = ACHIEVEMENTS.get(code)
    if item is None:
        raise NotFound("Такого досягнення немає.")
    repository = WalletRepository(session)
    await repository.lock(user.id)
    key = f"achievement:{code}"
    if await repository.by_key(user.id, key):
        return 0
    if await item.measure(repository, user) < item.goal:
        raise Conflict("Досягнення ще не виконано.", "not_reached")
    await wallet.apply(session, user.id, item.amount, TransactionKind.REWARD, "achievement", key, item.title)
    await shop.unlock(session, user.id, code)
    await session.commit()
    return item.amount


def draw_prize(roll: int) -> Prize:
    """The prize for a number from 0 to 999."""
    for prize in PRIZES:
        roll -= prize.weight
        if roll < 0:
            return prize
    raise ValueError("the weights must add up to 1000")


async def play_lottery(session: AsyncSession, user: User) -> WinOut:
    """One free draw a day, decided here. Asking again the same day returns the same result."""
    repository = WalletRepository(session)
    await repository.lock(user.id)
    key = f"lottery:{today().isoformat()}"
    if existing := await repository.by_key(user.id, key):
        return _win(existing.amount, existing.note)
    prize = draw_prize(secrets.randbelow(1000))
    note = prize.code
    if prize.item and (won := await shop.unlock(session, user.id, "lottery")):
        note = f"{prize.code}|{won[0]}"
    await wallet.apply(session, user.id, prize.amount, TransactionKind.REWARD, "lottery", key, note)
    await session.commit()
    return _win(prize.amount, note)
