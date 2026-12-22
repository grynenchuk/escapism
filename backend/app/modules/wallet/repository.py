"""Every query about balances, their history and the progress rewards are based on."""

import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.follows.models import Follow
from app.modules.publications.models import Work, WorkStatus
from app.modules.social.models import Post, PostLike
from app.modules.social.visibility import is_published
from app.modules.users.models import Profile
from app.modules.wallet.models import Wallet, WalletTransaction


class WalletRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def lock(self, user_id: uuid.UUID) -> Wallet:
        """The wallet, created if needed and held until the transaction ends."""
        await self.session.execute(insert(Wallet).values(user_id=user_id).on_conflict_do_nothing())
        query = (
            select(Wallet)
            .where(Wallet.user_id == user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return (await self.session.scalars(query)).one()

    async def balance(self, user_id: uuid.UUID) -> int:
        found = await self.session.scalar(select(Wallet.balance).where(Wallet.user_id == user_id))
        return found or 0

    async def by_key(self, user_id: uuid.UUID, key: str) -> WalletTransaction | None:
        query = select(WalletTransaction).where(
            WalletTransaction.user_id == user_id, WalletTransaction.key == key
        )
        return (await self.session.scalars(query)).first()

    async def purchases(self, reason: str, user_id: uuid.UUID | None) -> Sequence[WalletTransaction]:
        """What was bought for one reason, oldest first."""
        query = (
            select(WalletTransaction)
            .where(WalletTransaction.reason == reason, WalletTransaction.amount < 0)
            .order_by(WalletTransaction.created_at, WalletTransaction.id)
        )
        if user_id is not None:
            query = query.where(WalletTransaction.user_id == user_id)
        return (await self.session.scalars(query)).all()

    async def balances(self, user_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
        query = select(Wallet.user_id, Wallet.balance).where(Wallet.user_id.in_(user_ids))
        return {user_id: balance for user_id, balance in (await self.session.execute(query)).all()}

    async def add(self, row: WalletTransaction) -> None:
        self.session.add(row)
        await self.session.flush()

    async def history(
        self,
        user_id: uuid.UUID | None,
        kind: str | None,
        direction: str | None,
        limit: int,
        offset: int,
    ) -> tuple[Sequence[tuple[WalletTransaction, str, str]], int]:
        query = select(WalletTransaction, Profile.alias, Profile.slug).join(
            Profile, Profile.user_id == WalletTransaction.user_id
        )
        if user_id:
            query = query.where(WalletTransaction.user_id == user_id)
        if kind:
            query = query.where(WalletTransaction.kind == kind)
        if direction == "in":
            query = query.where(WalletTransaction.amount > 0)
        elif direction == "out":
            query = query.where(WalletTransaction.amount < 0)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery())) or 0
        rows = await self.session.execute(
            query.order_by(WalletTransaction.id.desc()).limit(limit).offset(offset)
        )
        return [(row, alias, slug) for row, alias, slug in rows.all()], total

    async def totals(self, user_id: uuid.UUID) -> tuple[int, int]:
        """Everything ever received and everything ever spent. A returned auction bid is neither: it
        takes back from what was spent."""
        returned = await self.session.scalar(
            select(func.coalesce(func.sum(WalletTransaction.amount), 0)).where(
                WalletTransaction.user_id == user_id, WalletTransaction.reason == "auction_refund"
            )
        )
        row = (
            await self.session.execute(
                select(
                    func.coalesce(func.sum(WalletTransaction.amount).filter(WalletTransaction.amount > 0), 0),
                    func.coalesce(func.sum(WalletTransaction.amount).filter(WalletTransaction.amount < 0), 0),
                ).where(WalletTransaction.user_id == user_id)
            )
        ).one()
        back = int(returned or 0)
        return int(row[0]) - back, -int(row[1]) - back

    async def count_since(self, user_id: uuid.UUID, reason: str, since: datetime) -> int:
        query = select(func.count()).where(
            WalletTransaction.user_id == user_id,
            WalletTransaction.reason == reason,
            WalletTransaction.created_at >= since,
        )
        return await self.session.scalar(query) or 0

    async def keys_of(self, user_id: uuid.UUID, reason: str, limit: int = 400) -> list[str]:
        query = (
            select(WalletTransaction.key)
            .where(WalletTransaction.user_id == user_id, WalletTransaction.reason == reason)
            .order_by(WalletTransaction.id.desc())
            .limit(limit)
        )
        return list(await self.session.scalars(query))

    # Progress towards achievements

    async def published_works(self, user_id: uuid.UUID) -> int:
        query = select(func.count()).where(Work.author_id == user_id, Work.status == WorkStatus.PUBLISHED)
        return await self.session.scalar(query) or 0

    async def posts(self, user_id: uuid.UUID) -> int:
        query = select(func.count()).where(Post.user_id == user_id, is_published())
        return await self.session.scalar(query) or 0

    async def likes_received(self, user_id: uuid.UUID) -> int:
        query = (
            select(func.count())
            .select_from(PostLike)
            .join(Post, Post.id == PostLike.post_id)
            .where(Post.user_id == user_id, PostLike.user_id != user_id)
        )
        return await self.session.scalar(query) or 0

    async def followers(self, user_id: uuid.UUID) -> int:
        return await self.session.scalar(select(func.count()).where(Follow.author_id == user_id)) or 0
