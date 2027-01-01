"""Reactions bought with Sparks."""

from sqlalchemy import text

from tests.api.conftest import World
from tests.api.test_communities import API
from tests.api.test_honours import writer


async def fill(world: World, user_id: str, balance: int) -> None:
    async with world.database.session() as session:
        await session.execute(
            text(
                "insert into app.wallets (user_id, balance) values (:id, :balance) "
                "on conflict (user_id) do update set balance = :balance"
            ),
            {"id": user_id, "balance": balance},
        )
        await session.commit()


async def test_a_reaction_is_bought_once_and_only_then_used(world: World) -> None:
    client = world.client
    me = await writer(world, client, "a@example.com", "Ада")
    post = await client.post(f"{API}/posts", json={"body": "Перший допис.", "topic": "Про зиму"})
    assert post.status_code == 201, post.text
    url = f"{API}/posts/{post.json()['id']}/reaction"

    refused = await client.put(url, json={"kind": "rose"})
    assert refused.status_code == 403, refused.text
    await fill(world, me["id"], 0)
    assert (await client.post(f"{API}/reactions/rose/buy")).status_code == 409

    await fill(world, me["id"], 100)
    for _ in range(2):
        bought = await client.post(f"{API}/reactions/rose/buy")
        assert bought.status_code == 200, bought.text
    async with world.database.session() as session:
        left = await session.execute(
            text("select balance from app.wallets where user_id = :id"), {"id": me["id"]}
        )
        assert left.scalar_one() == 70
    assert [one["kind"] for one in bought.json() if one["owned"]] == ["rose"]
    assert (await client.put(url, json={"kind": "rose"})).status_code == 204


async def test_the_new_reactions_are_kept_free_and_bought(world: World) -> None:
    client = world.client
    me = await writer(world, client, "a@example.com", "Ада")
    post = await client.post(f"{API}/posts", json={"body": "Перший допис.", "topic": "Про зиму"})
    url = f"{API}/posts/{post.json()['id']}/reaction"
    for kind in (
        "hug",
        "clap",
        "kiss",
        "cry",
        "think",
        "party",
        "shy",
        "sleepy",
        "sun",
        "rainbow",
        "ghost",
        "balloon",
        "cookie",
        "writing",
        "eye",
        "manicure",
        "lipbite",
        "pepper",
        "wilted",
        "blackheart",
        "wine",
        "skull",
        "heartbreak",
    ):
        assert (await client.put(url, json={"kind": kind})).status_code == 204, kind
    await fill(world, me["id"], 2000)
    for kind in (
        "cat",
        "owl",
        "snowman",
        "bear",
        "fireworks",
        "dragon",
        "rocket",
        "fox",
        "whale",
        "jellyfish",
        "volcano",
    ):
        assert (await client.put(url, json={"kind": kind})).status_code == 403, kind
        assert (await client.post(f"{API}/reactions/{kind}/buy")).status_code == 200, kind
        assert (await client.put(url, json={"kind": kind})).status_code == 204, kind
