"""Balances. `apply` is the only place a balance changes, whoever asks."""

import uuid
from collections.abc import Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, NotFound
from app.modules.audit import service as audit
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require
from app.modules.wallet.models import TransactionKind, WalletTransaction
from app.modules.wallet.repository import WalletRepository
from app.modules.wallet.schemas import TransactionOut

MAX_BALANCE = 1_000_000_000


class InsufficientFunds(Conflict):
    def __init__(self) -> None:
        super().__init__("Бракує Іскорок.", "insufficient_funds")


async def apply(
    session: AsyncSession,
    user_id: uuid.UUID,
    amount: int,
    kind: TransactionKind,
    reason: str,
    key: str,
    note: str = "",
    actor_id: uuid.UUID | None = None,
) -> tuple[WalletTransaction, bool]:
    """Changes a balance once per `key`. Returns the history row and whether it is new. The caller commits.

    The wallet row is locked first, so of two requests with the same key, or two that spend the same
    Sparks, the second sees what the first did.
    """
    repository = WalletRepository(session)
    wallet = await repository.lock(user_id)
    if existing := await repository.by_key(user_id, key):
        return existing, False
    balance = wallet.balance + amount
    if balance < 0:
        raise InsufficientFunds()
    if balance > MAX_BALANCE:
        raise Conflict("Баланс не може бути таким великим.", "balance_limit")
    wallet.balance = balance
    row = WalletTransaction(
        user_id=user_id,
        amount=amount,
        balance_after=balance,
        kind=kind,
        reason=reason,
        note=note[:300],
        key=key,
        actor_id=actor_id,
    )
    await repository.add(row)
    return row, True


async def hold(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Locks the wallet until the transaction ends, for a caller that may pay after taking other locks."""
    await WalletRepository(session).lock(user_id)


async def balance(session: AsyncSession, user_id: uuid.UUID) -> int:
    return await WalletRepository(session).balance(user_id)


async def bought(session: AsyncSession, user_id: uuid.UUID, key: str) -> bool:
    """Whether what `apply` would pay for under this key is already paid."""
    return await WalletRepository(session).by_key(user_id, key) is not None


async def purchases(
    session: AsyncSession, reason: str, user_id: uuid.UUID | None = None
) -> Sequence[WalletTransaction]:
    return await WalletRepository(session).purchases(reason, user_id)


async def balances(session: AsyncSession, user_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
    return await WalletRepository(session).balances(user_ids)


async def history(
    session: AsyncSession,
    user: User,
    kind: TransactionKind | None,
    direction: str | None,
    limit: int,
    offset: int,
) -> tuple[list[TransactionOut], int]:
    rows, total = await WalletRepository(session).history(user.id, kind, direction, limit, offset)
    return [TransactionOut.of(row) for row, _, _ in rows], total


# Administration


async def all_history(
    session: AsyncSession,
    actor: User,
    user_id: uuid.UUID | None,
    kind: TransactionKind | None,
    limit: int,
    offset: int,
) -> tuple[list[TransactionOut], int]:
    require(permissions_of(actor), Permission.ECONOMY_MANAGE)
    rows, total = await WalletRepository(session).history(user_id, kind, None, limit, offset)
    return [TransactionOut.of(row, alias, slug) for row, alias, slug in rows], total


async def balance_of(session: AsyncSession, actor: User, user_id: uuid.UUID) -> int:
    require(permissions_of(actor), Permission.ECONOMY_MANAGE)
    return await balance(session, user_id)


async def adjust(
    session: AsyncSession,
    actor: User,
    user_id: uuid.UUID,
    amount: int,
    note: str,
    request_id: uuid.UUID,
) -> TransactionOut:
    """An administrator adds or takes Sparks. Repeating the same request changes nothing."""
    require(permissions_of(actor), Permission.ECONOMY_MANAGE)
    if user_id == actor.id:
        raise Forbidden("Свій баланс змінити не можна: попроси іншого адміністратора.", "self")
    target = await users.get(session, user_id)
    if target is None:
        raise NotFound("Користувача не знайдено.")
    kind = TransactionKind.ADMIN_GRANT if amount > 0 else TransactionKind.ADMIN_DEDUCT
    row, new = await apply(session, target.id, amount, kind, "admin", f"admin:{request_id}", note, actor.id)
    if new:
        action = "wallet.grant" if amount > 0 else "wallet.deduct"
        audit.record(
            session, actor, action, "user", target.id, target.profile.alias, amount=amount, note=note
        )
        await notify(
            session,
            [target.id],
            None,
            NotificationKind.SPARKS_ADJUSTED,
            group=f"sparks:{request_id}",
            subject=f"нараховано іскор: {amount}" if amount > 0 else f"списано іскор: {-amount}",
            note=note,
            link="/wallet",
        )
    elif row.amount != amount:
        raise Conflict("Цей запит уже виконано з іншою сумою.", "request_reused")
    await session.commit()
    return TransactionOut.of(row, target.profile.alias, target.profile.slug)
