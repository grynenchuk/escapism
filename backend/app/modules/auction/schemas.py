"""API shapes of the auction."""

import uuid
from datetime import date, datetime

from pydantic import Field

from app.api.schemas import In
from app.modules.publications.schemas import AuthorOut


class AuctionOut(In):
    # The week being bid for, and when bidding for it ends.
    week: date
    closes_at: datetime
    highest: int
    my_bid: int
    # The smallest bid that would be accepted now.
    min_bid: int
    bidders: int
    balance: int
    # A winner is shown to others, so only public profiles may bid.
    may_bid: bool
    # Featured this week.
    winner: AuthorOut | None


class WinnerOut(In):
    winner: AuthorOut | None


class Bid(In):
    # The whole bid, not the addition to an earlier one.
    amount: int = Field(ge=1, le=100_000_000)
    request_id: uuid.UUID
