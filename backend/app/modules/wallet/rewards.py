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

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.modules.achievements.signals import touched
from app.modules.publications.models import TinderLike
from app.modules.shop import service as shop
from app.modules.users.appearance import is_premium
from app.modules.users.models import User
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind
from app.modules.wallet.repository import WalletRepository
from app.modules.wallet.schemas import (
    AchievementOut,
    LetterOut,
    LettersOut,
    LotteryOut,
    LotteryPrizeOut,
    RewardsOut,
    RuleOut,
    SpinOut,
    WalletOut,
    WheelOut,
    WheelSegmentOut,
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
    "premium_daily": Rule("Преміум: подвійний щоденний бонус", 10, 1),
    "streak": Rule("Сім днів поспіль", 40, 1),
    "publication": Rule("Опублікований твір", 25, 2),
    "comment": Rule("Коментар або тема в обговоренні", 3, 5),
    "like_received": Rule("Твій допис уподобали", 2, 15),
    "follower": Rule("Новий підписник", 5, 5),
    "tinder": Rule("20 вподобань у Літературному тіндері", 50),
}
STREAK_DAYS = 7
# The likes in the Literary Tinder that earn its reward, as on the first Escapism.
TINDER_GOAL = 20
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


# The wheel of fortune costs Sparks per spin. Its segments are listed clockwise from the top, the
# way they are drawn; the odds shown to players are these. On average it gives back about what it takes.
WHEEL_COST = 30
WHEEL_DAILY_LIMIT = 10
WHEEL = (
    Prize("wheel10", 10, 280),
    Prize("wheel100", 100, 50),
    Prize("wheel20", 20, 200),
    Prize("wheel_jackpot", 500, 8, item=True),
    Prize("wheel30", 30, 130),
    Prize("wheel250", 250, 22),
    Prize("wheel_none", 0, 220),
    Prize("wheel50", 50, 90),
)


# One sealed letter a day, free, picked from the envelopes beside the wheel. Every letter pays something;
# the odds shown to players are these, and they are the same for every envelope.
LETTERS = (
    Prize("letter2", 2, 300),
    Prize("letter4", 4, 280),
    Prize("letter8", 8, 220),
    Prize("letter15", 15, 120),
    Prize("letter40", 40, 60),
    Prize("letter100", 100, 18),
    Prize("letter_gold", 200, 2, item=True),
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


async def count_tinder_like(session: AsyncSession, user_id: uuid.UUID, work_id: uuid.UUID) -> int:
    """Counts a text liked in the Literary Tinder and pays for every twentieth. The caller commits."""
    # Locked first, so two likes at once are counted one after the other.
    await WalletRepository(session).lock(user_id)
    added = await session.execute(
        insert(TinderLike)
        .values(user_id=user_id, work_id=work_id)
        .on_conflict_do_nothing()
        .returning(TinderLike.work_id)
    )
    if added.first() is None:
        return 0
    liked = await session.scalar(
        select(func.count()).select_from(TinderLike).where(TinderLike.user_id == user_id)
    )
    if not liked or liked % TINDER_GOAL:
        return 0
    return await award(session, user_id, "tinder", str(liked))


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
    letter = await repository.by_key(user.id, f"letter:{day.isoformat()}")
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
        wheel=WheelOut(
            cost=WHEEL_COST,
            daily_limit=WHEEL_DAILY_LIMIT,
            spins_today=await repository.count_since(user.id, "wheel", since),
            segments=[
                WheelSegmentOut(
                    code=prize.code, amount=prize.amount, chance=prize.weight / 10, item=prize.item
                )
                for prize in WHEEL
            ],
        ),
        letters=LettersOut(
            available=letter is None,
            opened=_letter(letter.amount, letter.note) if letter else None,
            prizes=[
                WheelSegmentOut(
                    code=prize.code, amount=prize.amount, chance=prize.weight / 10, item=prize.item
                )
                for prize in LETTERS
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
    if is_premium(user.profile.premium_until):
        paid += await award(session, user.id, "premium_daily", day.isoformat())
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


def letter_prize(roll: int) -> Prize:
    """What a letter pays for a number from 0 to 999."""
    for prize in LETTERS:
        roll -= prize.weight
        if roll < 0:
            return prize
    raise ValueError("the weights must add up to 1000")


def _letter(amount: int, note: str) -> LetterOut:
    """The note of a letter row is the prize code, the envelope, then the name of the item won, if any."""
    code, envelope, item = note.split("|", 2)
    return LetterOut(envelope=int(envelope), code=code, amount=amount, item_name=item or None)


async def open_letter(session: AsyncSession, user: User, envelope: int) -> LetterOut:
    """One free letter a day, decided here. Asking again the same day returns the letter already open."""
    repository = WalletRepository(session)
    await repository.lock(user.id)
    key = f"letter:{today().isoformat()}"
    if existing := await repository.by_key(user.id, key):
        return _letter(existing.amount, existing.note)
    prize = letter_prize(secrets.randbelow(1000))
    # Its item comes from the same collection as the wheel's jackpot.
    item = await shop.unlock_one(session, user.id, "wheel") if prize.item else None
    note = f"{prize.code}|{envelope}|{item or ''}"
    await wallet.apply(session, user.id, prize.amount, TransactionKind.REWARD, "letter", key, note)
    await touched(session, user.id)
    await session.commit()
    return _letter(prize.amount, note)


def wheel_segment(roll: int) -> int:
    """The segment for a number from 0 to 999."""
    for at, prize in enumerate(WHEEL):
        roll -= prize.weight
        if roll < 0:
            return at
    raise ValueError("the weights must add up to 1000")


async def _spin_result(repository: WalletRepository, user: User, request_id: uuid.UUID) -> SpinOut:
    """What an earlier spin with this request gave. Its prize row's note is the code, then the item."""
    prize = await repository.by_key(user.id, f"wheel_prize:{request_id}")
    code, _, item = (prize.note if prize else "wheel_none").partition("|")
    segment = next((at for at, entry in enumerate(WHEEL) if entry.code == code), 0)
    return SpinOut(
        code=code,
        segment=segment,
        amount=prize.amount if prize else 0,
        item_name=item or None,
        balance=await repository.balance(user.id),
    )


async def spin_wheel(session: AsyncSession, user: User, request_id: uuid.UUID) -> SpinOut:
    """Takes the price of a spin and pays what the wheel gives, in one transaction, decided here.

    Sending the same request again returns the same result without charging again.
    """
    repository = WalletRepository(session)
    await repository.lock(user.id)
    key = f"wheel:{request_id}"
    if await repository.by_key(user.id, key):
        return await _spin_result(repository, user, request_id)
    if await repository.count_since(user.id, "wheel", _midnight(today())) >= WHEEL_DAILY_LIMIT:
        raise Conflict("На сьогодні оберти скінчилися. Колесо чекає на тебе завтра.", "wheel_limit")
    await wallet.apply(
        session, user.id, -WHEEL_COST, TransactionKind.PURCHASE, "wheel", key, "Колесо фортуни"
    )
    at = wheel_segment(secrets.randbelow(1000))
    prize = WHEEL[at]
    note = prize.code
    if prize.item and (won := await shop.unlock_one(session, user.id, "wheel")):
        note = f"{prize.code}|{won}"
    if prize.amount:
        await wallet.apply(
            session,
            user.id,
            prize.amount,
            TransactionKind.REWARD,
            "wheel_prize",
            f"wheel_prize:{request_id}",
            note,
        )
    await touched(session, user.id)
    await session.commit()
    return SpinOut(
        code=prize.code,
        segment=at,
        amount=prize.amount,
        item_name=note.partition("|")[2] or None,
        balance=await repository.balance(user.id),
    )
