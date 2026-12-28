"""Stakes, and a duel that needs no separate accepting."""

from typing import Any

import httpx
from sqlalchemy import text

from tests.api.conftest import World
from tests.api.test_communities import API
from tests.api.test_duels import end_voting, pair

MINE = "Падає сніг на місто, тихо і довго, наче лист без адреси."
THEIRS = "Зима прийшла вночі, і ніхто не встиг зачинити вікна."


async def sparks(world: World, user_id: str) -> int:
    """What stakes alone did to the 500 given; rewards for other things are not the matter here."""
    async with world.database.session() as session:
        found = await session.execute(
            text(
                "select coalesce(sum(amount), 0) from app.wallet_transactions "
                "where user_id = :id and reason like 'duel!_%' escape '!'"
            ),
            {"id": user_id},
        )
        return 500 + int(found.scalar_one())


async def give(world: World, user_id: str) -> None:
    async with world.database.session() as session:
        await session.execute(
            text(
                "insert into app.wallets (user_id, balance) values (:id, 500) "
                "on conflict (user_id) do update set balance = 500"
            ),
            {"id": user_id},
        )
        await session.commit()


async def call_out(client: httpx.AsyncClient, slug: str, stake: int) -> dict[str, Any]:
    response = await client.post(
        f"{API}/duels", json={"opponent_slug": slug, "theme": "Перший сніг", "body": MINE, "stake": stake}
    )
    assert response.status_code == 201, response.text
    return dict(response.json())


async def test_answering_with_a_text_starts_the_vote_and_declining_returns_the_stake(world: World) -> None:
    one, first, two, second = await pair(world)
    for who in (first, second):
        await give(world, who["id"])
    slug = (await two.get(f"{API}/me")).json()["slug"]

    declined = await call_out(one, slug, 50)
    assert await sparks(world, first["id"]) == 450
    assert (await two.post(f"{API}/duels/{declined['id']}/decline")).status_code == 200
    assert await sparks(world, first["id"]) == 500

    duel = await call_out(one, slug, 100)
    hidden = (await two.get(f"{API}/duels/{duel['id']}")).json()
    assert hidden["texts"] == [] and hidden["stake"] == 100
    answered = await two.post(f"{API}/duels/{duel['id']}/accept", json={"body": THEIRS})
    assert answered.status_code == 200, answered.text
    assert answered.json()["phase"] == "voting"
    assert await sparks(world, second["id"]) == 400

    # Nobody voted: everybody gets their own back.
    await end_voting(world, duel["id"])
    assert await sparks(world, first["id"]) == 500
    assert await sparks(world, second["id"]) == 500


async def test_an_open_call_carries_its_text_and_stake(world: World) -> None:
    one, first, two, second = await pair(world)
    for who in (first, second):
        await give(world, who["id"])
    call = await one.post(f"{API}/duels/calls", json={"theme": "Місто", "body": MINE, "stake": 10})
    assert call.status_code == 201, call.text
    assert await sparks(world, first["id"]) == 490
    met = await two.post(f"{API}/duels/calls/{call.json()['id']}/accept", json={"body": THEIRS})
    assert met.status_code == 200, met.text
    assert met.json()["phase"] == "voting" and met.json()["stake"] == 10
    assert await sparks(world, second["id"]) == 490
