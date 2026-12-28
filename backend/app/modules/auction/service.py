"""The weekly author auction. Whoever bids most is featured as the author of the following week.

Bidding for a week is open during the week before it, by Kyiv time. A bid takes its Sparks at once;
raising it takes only the difference. When the week begins, the highest bid wins and every other one is
returned in full. Settling runs as a job, and again on any read, so a late job loses nothing.
"""

from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden
from app.modules.achievements.signals import touched
from app.modules.auction.models import AuctionBid, AuctionResult
from app.modules.auction.repository import AuctionRepository
from app.modules.auction.schemas import AuctionOut, Bid, WinnerOut
from app.modules.jobs.service import enqueue
from app.modules.publications.schemas import AuthorOut
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users.models import User
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind
from app.modules.wallet.repository import WalletRepository
from app.modules.wallet.rewards import ZONE, today

SETTLE_JOB = "auction.settle"
REFUND = "auction_refund"


def monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def open_week() -> date:
    """The week being bid for now."""
    return monday(today()) + timedelta(days=7)


def starts(week: date) -> datetime:
    return datetime.combine(week, time.min, ZONE).astimezone(UTC)


async def settle(session: AsyncSession, week: date) -> str:
    """Decides a week that has begun and returns the losing bids, once. The caller commits."""
    if datetime.now(UTC) < starts(week):
        return "not yet"
    repository = AuctionRepository(session)
    await repository.lock_week(week)
    if await repository.result(week):
        return "already settled"
    bids = await repository.bids(week)
    winner: AuctionBid | None = None
    for bid in bids:
        if await repository.public_profile(bid.user_id):
            winner = bid
            break
    # Wallets are locked in one order, so two settlements cannot wait for each other.
    for bid in sorted(bids, key=lambda one: one.user_id):
        if bid is winner:
            continue
        await wallet.apply(
            session,
            bid.user_id,
            bid.amount,
            TransactionKind.REWARD,
            REFUND,
            f"{REFUND}:{week}",
            "Повернення ставки аукціону",
        )
    repository.add(
        AuctionResult(
            week=week,
            winner_id=winner.user_id if winner else None,
            amount=winner.amount if winner else 0,
        )
    )
    if winner:
        await notify(
            session,
            [winner.user_id],
            None,
            NotificationKind.AUCTION_WON,
            group=f"auction:{week}",
            subject=f"твоя ставка перемогла: тиждень з {week:%d.%m}",
            link="/auction",
        )
    await session.flush()
    if winner:
        await touched(session, winner.user_id)
    return "settled"


async def _settle_due(session: AsyncSession) -> None:
    for week in await AuctionRepository(session).unsettled_weeks(monday(today())):
        await settle(session, week)
    await session.commit()


async def _featured(repository: AuctionRepository) -> AuthorOut | None:
    """Who won the week that is running, while their profile stays public."""
    result = await repository.result(monday(today()))
    if result is None or result.winner_id is None:
        return None
    profile = await repository.public_profile(result.winner_id)
    return AuthorOut.of(profile) if profile else None


async def winner(session: AsyncSession) -> WinnerOut:
    await _settle_due(session)
    return WinnerOut(winner=await _featured(AuctionRepository(session)))


async def state(session: AsyncSession, user: User) -> AuctionOut:
    await _settle_due(session)
    repository = AuctionRepository(session)
    week = open_week()
    highest, bidders = await repository.standing(week)
    mine = await repository.bid_of(week, user.id)
    return AuctionOut(
        week=week,
        closes_at=starts(week),
        highest=highest,
        my_bid=mine.amount if mine else 0,
        min_bid=highest + 1,
        bidders=bidders,
        balance=await wallet.balance(session, user.id),
        may_bid=await repository.public_profile(user.id) is not None,
        winner=await _featured(repository),
    )


async def bid(session: AsyncSession, user: User, body: Bid) -> AuctionOut:
    """Puts down or raises a bid. Repeating the same request changes nothing."""
    repository = AuctionRepository(session)
    week = open_week()
    await repository.lock_week(week)
    # The week may have turned while waiting for the lock.
    if open_week() != week:
        raise Conflict("Торги за цей тиждень щойно закрилися. Онови сторінку.", "auction_closed")
    if await repository.public_profile(user.id) is None:
        raise Forbidden("Щоб брати участь, відкрий профіль для читачів.", "profile_private")

    key = f"auction:{body.request_id}"
    note = f"Ставка {body.amount} на аукціоні «Тиждень на видноті» {week}"
    await WalletRepository(session).lock(user.id)
    if done := await WalletRepository(session).by_key(user.id, key):
        if done.note != note:
            raise Conflict("Цей запит уже виконано з іншою ставкою.", "request_reused")
        return await state(session, user)

    highest, _ = await repository.standing(week)
    if body.amount <= highest:
        raise Conflict(f"Ставка має бути більшою за {highest}.", "bid_too_low")
    mine = await repository.bid_of(week, user.id)
    added = body.amount - (mine.amount if mine else 0)
    await wallet.apply(session, user.id, -added, TransactionKind.PURCHASE, "auction", key, note)
    if mine:
        mine.amount = body.amount
        mine.bid_at = datetime.now(UTC)
    else:
        repository.add(AuctionBid(week=week, user_id=user.id, amount=body.amount))
    # One job for each week; the sweep starts it when its time comes.
    delay = starts(week) - datetime.now(UTC) + timedelta(minutes=1)
    await enqueue(session, SETTLE_JOB, {"week": week.isoformat()}, f"auction:{week}", delay)
    await session.commit()
    return await state(session, user)
