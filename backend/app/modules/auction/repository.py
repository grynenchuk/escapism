"""Every query about the auction."""

import uuid
from collections.abc import Sequence
from datetime import date

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auction.models import AuctionBid, AuctionResult
from app.modules.users.models import Profile, User, UserStatus


class AuctionRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def lock_week(self, week: date) -> None:
        """Bids and settlement of one week happen one at a time, until the transaction ends.

        Always taken before any wallet's lock.
        """
        await self.session.execute(
            text("select pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": f"auction:{week}"}
        )

    async def bid_of(self, week: date, user_id: uuid.UUID) -> AuctionBid | None:
        return await self.session.get(AuctionBid, (week, user_id), populate_existing=True)

    async def bids(self, week: date) -> Sequence[AuctionBid]:
        """In the order that decides: the highest first, and of equals the earlier."""
        query = (
            select(AuctionBid)
            .where(AuctionBid.week == week)
            .order_by(AuctionBid.amount.desc(), AuctionBid.bid_at, AuctionBid.user_id)
        )
        return (await self.session.scalars(query)).all()

    async def standing(self, week: date) -> tuple[int, int]:
        """The highest bid and how many people bid."""
        query = select(func.coalesce(func.max(AuctionBid.amount), 0), func.count()).where(
            AuctionBid.week == week
        )
        highest, people = (await self.session.execute(query)).one()
        return int(highest), int(people)

    def add(self, row: AuctionBid | AuctionResult) -> None:
        self.session.add(row)

    async def result(self, week: date) -> AuctionResult | None:
        return await self.session.get(AuctionResult, week, populate_existing=True)

    async def unsettled_weeks(self, up_to: date) -> Sequence[date]:
        settled = select(AuctionResult.week)
        query = (
            select(AuctionBid.week)
            .where(AuctionBid.week <= up_to, AuctionBid.week.not_in(settled))
            .distinct()
            .order_by(AuctionBid.week)
        )
        return (await self.session.scalars(query)).all()

    async def public_profile(self, user_id: uuid.UUID) -> Profile | None:
        """The profile, if it may be shown to anyone."""
        query = (
            select(Profile)
            .join(User, User.id == Profile.user_id)
            .where(
                Profile.user_id == user_id,
                Profile.is_public.is_(True),
                User.status == UserStatus.ACTIVE,
            )
            .execution_options(populate_existing=True)
        )
        return (await self.session.scalars(query)).first()
