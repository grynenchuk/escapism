"""Reactions sold for Sparks: bought once, used in posts, comments and every chat."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Forbidden, NotFound
from app.modules.reactions.models import ReactionUnlock
from app.modules.reactions.schemas import ReactionForSale
from app.modules.users.models import User
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind

PRICES = {
    "rose": 30,
    "raven": 50,
    "butterfly": 50,
    "lantern": 80,
    "crystal": 100,
    "phoenix": 150,
    "cat": 60,
    "owl": 60,
    "snowman": 70,
    "bear": 90,
    "fireworks": 100,
    "dragon": 150,
    "rocket": 80,
    "fox": 90,
    "whale": 110,
    "jellyfish": 120,
    "volcano": 140,
}


async def _owned(session: AsyncSession, user: User) -> set[str]:
    query = select(ReactionUnlock.kind).where(ReactionUnlock.user_id == user.id)
    return set(await session.scalars(query))


async def shelf(session: AsyncSession, user: User) -> list[ReactionForSale]:
    owned = await _owned(session, user)
    return [ReactionForSale(kind=kind, price=price, owned=kind in owned) for kind, price in PRICES.items()]


async def buy(session: AsyncSession, user: User, kind: str) -> list[ReactionForSale]:
    """Buying what one has already costs nothing."""
    price = PRICES.get(kind)
    if price is None:
        raise NotFound("Такої реакції в крамниці немає.")
    # Two clicks at once must not pay twice.
    await wallet.hold(session, user.id)
    if kind not in await _owned(session, user):
        await wallet.apply(
            session,
            user.id,
            -price,
            TransactionKind.PURCHASE,
            "reaction",
            f"reaction:{kind}:{user.id}",
            "Нова реакція",
        )
        session.add(ReactionUnlock(user_id=user.id, kind=kind))
        await session.commit()
    return await shelf(session, user)


async def require(session: AsyncSession, user: User, kind: str | None) -> None:
    """Refuses a reaction that is for sale and has not been bought."""
    if kind in PRICES and await session.get(ReactionUnlock, (user.id, kind)) is None:
        raise Forbidden("Спочатку придбай цю реакцію за Іскорки.", "reaction_locked")
