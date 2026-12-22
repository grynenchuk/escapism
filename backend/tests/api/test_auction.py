"""The weekly author auction: bids, the winner, and the return of what did not win."""

import asyncio
import uuid
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest

from app.modules.wallet.rewards import today
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_economy import balance, give
from tests.api.test_posts import code


async def bidder(world: World, client: httpx.AsyncClient, email: str, alias: str) -> str:
    """An open profile with 1000 Sparks."""
    me = await person(world, client, email, alias)
    assert (await client.patch(f"{API}/me", json={"is_public": True})).status_code == 200
    await give(world, me["id"], 900)
    return str(me["slug"])


async def bid(client: httpx.AsyncClient, amount: int, request: str | None = None) -> httpx.Response:
    body = {"amount": amount, "request_id": request or str(uuid.uuid4())}
    return await client.post(f"{API}/me/auction/bids", json=body)


def next_week(monkeypatch: pytest.MonkeyPatch) -> None:
    later = today() + timedelta(days=7)

    def moved() -> date:
        return later

    monkeypatch.setattr("app.modules.auction.service.today", moved)
    # The clock that says the week has begun.
    long_ago = datetime(2000, 1, 1, tzinfo=UTC)
    monkeypatch.setattr("app.modules.auction.service.starts", lambda week: long_ago)


async def test_a_raise_takes_only_the_difference_and_a_request_counts_once(world: World) -> None:
    await bidder(world, world.client, "a@example.com", "Ада")
    request = str(uuid.uuid4())
    both = await asyncio.gather(bid(world.client, 100, request), bid(world.client, 100, request))
    assert [answer.status_code for answer in both] == [200, 200], both[0].text + both[1].text
    assert await balance(world.client) == 900
    assert code(await bid(world.client, 200, request)) == (409, "request_reused")
    assert code(await bid(world.client, 100)) == (409, "bid_too_low")

    raised = (await bid(world.client, 250)).json()
    assert (raised["my_bid"], raised["highest"], raised["min_bid"], raised["balance"]) == (250, 250, 251, 750)
    assert code(await bid(world.client, 5000)) == (409, "insufficient_funds")
    assert await balance(world.client) == 750


async def test_a_private_profile_cannot_bid(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    assert (await world.client.patch(f"{API}/me", json={"is_public": False})).status_code == 200
    assert code(await bid(world.client, 10)) == (403, "profile_private")
    assert await balance(world.client) == 100


async def test_the_highest_bid_wins_and_the_others_get_everything_back(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    await bidder(world, world.client, "a@example.com", "Ада")
    async with world.other_client() as other:
        second = await bidder(world, other, "b@example.com", "Боян")
        assert (await bid(world.client, 100)).status_code == 200
        assert (await bid(other, 300)).status_code == 200
        assert (await world.client.get(f"{API}/auction/winner")).json() == {"winner": None}

        next_week(monkeypatch)
        # Read twice at once: the week is settled once.
        both = await asyncio.gather(world.client.get(f"{API}/me/auction"), other.get(f"{API}/me/auction"))
        assert [answer.status_code for answer in both] == [200, 200], both[0].text + both[1].text
        assert both[0].json()["winner"]["slug"] == second
        assert await balance(world.client) == 1000
        assert await balance(other) == 700
        wallet = (await world.client.get(f"{API}/me/wallet")).json()
        # A returned bid is neither earned nor spent.
        assert (wallet["earned"], wallet["spent"]) == (1000, 0)


async def test_a_winner_who_closed_the_profile_is_passed_over_and_refunded(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = await bidder(world, world.client, "a@example.com", "Ада")
    async with world.other_client() as other:
        await bidder(world, other, "b@example.com", "Боян")
        assert (await bid(world.client, 100)).status_code == 200
        assert (await bid(other, 300)).status_code == 200
        assert (await other.patch(f"{API}/me", json={"is_public": False})).status_code == 200

        next_week(monkeypatch)
        shown = (await world.client.get(f"{API}/auction/winner")).json()
        assert shown["winner"]["slug"] == first
        assert await balance(other) == 1000
        assert await balance(world.client) == 900
