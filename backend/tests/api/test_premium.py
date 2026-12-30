"""Premium bought with Sparks, what it opens, and the promotion of posts and works."""

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import update

from app.modules.premium.models import Promotion
from app.modules.users.models import Profile
from tests.api.conftest import World, count_now
from tests.api.test_communities import API, community, person
from tests.api.test_economy import balance, buy, give, shop, wear
from tests.api.test_honours import publish, writer
from tests.api.test_posts import code, write


async def me(client: httpx.AsyncClient) -> dict[str, Any]:
    return dict((await client.get(f"{API}/me")).json())


async def subscribe(
    client: httpx.AsyncClient, plan: str = "week", price: int = 700, request: str | None = None
) -> httpx.Response:
    body = {"plan": plan, "expected_price": price, "request_id": request or str(uuid.uuid4())}
    return await client.post(f"{API}/me/premium", json=body)


async def promote(
    client: httpx.AsyncClient, price: int, hours: int = 6, request: str | None = None, **target: str
) -> httpx.Response:
    body = {"hours": hours, "expected_price": price, "request_id": request or str(uuid.uuid4()), **target}
    return await client.post(f"{API}/me/promotions", json=body)


async def promotions(client: httpx.AsyncClient) -> dict[str, Any]:
    return dict((await client.get(f"{API}/me/promotions")).json())


async def promoted(client: httpx.AsyncClient) -> dict[str, list[str]]:
    body = (await client.get(f"{API}/promotions")).json()
    return {kind: [row["id"] for row in body[kind]] for kind in ("posts", "works")}


async def lapse(world: World, user_id: str) -> None:
    async with world.database.session() as session:
        yesterday = datetime.now(UTC) - timedelta(days=1)
        await session.execute(
            update(Profile).where(Profile.user_id == uuid.UUID(user_id)).values(premium_until=yesterday)
        )
        await session.commit()


async def test_premium_is_bought_once_per_request_and_later_ones_add_to_it(world: World) -> None:
    account = await person(world, world.client, "a@example.com", "Ада")
    assert account["premium_until"] is None
    poor = await subscribe(world.client)
    assert code(poor) == (409, "insufficient_funds")

    await give(world, account["id"], 2000)  # 2100 with the welcome gift
    assert code(await subscribe(world.client, price=1)) == (409, "price_changed")
    request = str(uuid.uuid4())
    first, again = await asyncio.gather(
        subscribe(world.client, request=request), subscribe(world.client, request=request)
    )
    assert first.status_code == again.status_code == 200, first.text + again.text
    assert await balance(world.client) == 1400
    one_week = datetime.fromisoformat((await me(world.client))["premium_until"])
    assert timedelta(days=6) < one_week - datetime.now(UTC) <= timedelta(days=7)
    assert code(await subscribe(world.client, "month", 1400, request)) == (409, "request_reused")

    longer = (await subscribe(world.client, "month", 1400)).json()
    assert longer["active"] is True and longer["balance"] == 0
    assert datetime.fromisoformat(longer["until"]) == one_week + timedelta(days=30)


async def test_premium_opens_reactions_items_and_the_double_daily_bonus(world: World) -> None:
    account = await person(world, world.client, "a@example.com", "Ада")
    slug = account["slug"]
    post = await write(world.client, topic="Осінь")
    reaction = f"{API}/posts/{post['id']}/reaction"
    items = await shop(world.client)
    dragon = items["premium-avatar-dragon"]
    assert dragon["access"] == "premium" and dragon["owned"] is False

    refused = await world.client.put(reaction, json={"kind": "crown"})
    assert code(refused) == (403, "premium_required")
    assert code(await buy(world.client, dragon)) == (403, "premium_required")
    assert code(await wear(world.client, avatar=dragon["slug"])) == (403, "premium_required")

    await give(world, account["id"], 700)
    assert (await subscribe(world.client)).status_code == 200
    assert (await world.client.put(reaction, json={"kind": "crown"})).status_code == 204
    assert (await wear(world.client, avatar=dragon["slug"])).status_code == 200
    assert (await shop(world.client))[dragon["slug"]]["owned"] is True
    assert (await world.client.post(f"{API}/me/rewards/daily")).json() == {"paid": 20}

    page = (await world.client.get(f"{API}/authors/{slug}")).json()
    assert page["appearance"] == {"avatar": dragon["slug"], "premium": "1"}

    # When it ends the item stops showing, and comes back with the next purchase.
    await lapse(world, account["id"])
    assert (await me(world.client))["appearance"] == {}
    assert (await world.client.get(f"{API}/authors/{slug}")).json()["appearance"] == {}
    assert (await shop(world.client))[dragon["slug"]]["owned"] is False
    assert code(await world.client.put(reaction, json={"kind": "fire"})) == (403, "premium_required")
    await give(world, account["id"], 700)
    assert (await subscribe(world.client)).status_code == 200
    assert (await me(world.client))["appearance"] == {"avatar": dragon["slug"]}


async def test_a_post_and_a_work_are_promoted_and_charged_once(world: World) -> None:
    author = await writer(world, world.client, "a@example.com", "Ада")
    post = await write(world.client, topic="Осінь")
    work = await publish(world.client, "Тихий вечір пада на старі дахи і мовчить")
    await give(
        world, author["id"], 825
    )  # 1000 with the welcome gift, 25 for publishing, 20 for the first poem and 30 for the first post
    await count_now(world)

    plans = (await promotions(world.client))["plans"]
    assert [(plan["hours"], plan["price"]) for plan in plans] == [(6, 200), (12, 500), (24, 1000)]
    assert code(await promote(world.client, 1, post_id=post["id"])) == (409, "price_changed")

    request = str(uuid.uuid4())
    both = await asyncio.gather(
        promote(world.client, 200, request=request, post_id=post["id"]),
        promote(world.client, 200, request=request, post_id=post["id"]),
    )
    assert [answer.status_code for answer in both] == [200, 200], both[0].text + both[1].text
    assert await balance(world.client) == 800
    assert code(await promote(world.client, 200, post_id=post["id"])) == (409, "already_promoted")
    assert (await promote(world.client, 500, 12, work_id=work)).status_code == 200
    assert await balance(world.client) == 300

    async with world.other_client() as visitor:
        assert await promoted(visitor) == {"posts": [post["id"]], "works": [work]}
    # The owner's own look is not counted.
    assert await promoted(world.client) == {"posts": [post["id"]], "works": [work]}
    mine = (await promotions(world.client))["items"]
    assert [(row["target"], row["views"], row["active"]) for row in mine] == [
        ("work", 1, True),
        ("post", 1, True),
    ]

    async with world.database.session() as session:
        await session.execute(update(Promotion).values(ends_at=datetime.now(UTC)))
        await session.commit()
    assert await promoted(world.client) == {"posts": [], "works": []}


async def test_only_ones_own_public_things_can_be_promoted(world: World) -> None:
    author = await person(world, world.client, "a@example.com", "Ада")
    await give(world, author["id"], 1860)  # 2000 with the welcome gift and two first achievements
    made = await community(world.client, privacy="private")
    secret = await write(world.client, community=made["slug"])
    open_post = await write(world.client, topic="Осінь")
    await count_now(world)

    assert (await promote(world.client, 200, post_id=secret["id"])).status_code == 404
    assert (await promote(world.client, 200, work_id=str(uuid.uuid4()))).status_code == 404
    async with world.other_client() as other:
        stranger = await person(world, other, "b@example.com", "Боян")
        await give(world, stranger["id"], 500)
        assert (await promote(other, 200, post_id=open_post["id"])).status_code == 404
        assert await balance(other) == 600
    assert await balance(world.client) == 2000

    # What stops being public after it was paid for is no longer shown.
    assert (await promote(world.client, 200, post_id=open_post["id"])).status_code == 200
    assert (await world.client.patch(f"{API}/me", json={"is_public": False})).status_code == 200
    assert await promoted(world.client) == {"posts": [], "works": []}


async def test_premium_promotes_cheaper_and_once_a_month_for_free(world: World) -> None:
    author = await person(world, world.client, "a@example.com", "Ада")
    await give(world, author["id"], 1100)
    assert (await subscribe(world.client)).status_code == 200  # 500 left
    posts = [await write(world.client, topic=f"Тема {number}") for number in range(6)]

    offer = await promotions(world.client)
    assert offer["free_available"] is True
    assert [plan["price"] for plan in offer["plans"]] == [120, 300, 600]

    assert (await promote(world.client, 0, post_id=posts[0]["id"])).status_code == 200
    assert await balance(world.client) == 500
    assert (await promotions(world.client))["free_available"] is False
    assert code(await promote(world.client, 0, post_id=posts[1]["id"])) == (409, "price_changed")
    # Premium keeps five running at once.
    for post in posts[1:5]:
        assert (await promote(world.client, 120, post_id=post["id"])).status_code == 200
    assert (await promotions(world.client))["max_active"] == 5
    full = await promote(world.client, 120, post_id=posts[5]["id"])
    assert code(full) == (409, "too_many_promotions")
    assert await balance(world.client) == 20


async def test_parallel_promotions_cannot_pass_the_limit(world: World) -> None:
    author = await person(world, world.client, "a@example.com", "Ада")
    await give(world, author["id"], 1900)
    posts = [await write(world.client, topic=f"Тема {number}") for number in range(5)]
    answers = await asyncio.gather(*(promote(world.client, 200, post_id=post["id"]) for post in posts))
    assert sorted(answer.status_code for answer in answers) == [200, 200, 200, 409, 409]
    assert await balance(world.client) == 1400
