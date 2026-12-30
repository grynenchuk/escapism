"""Challenging, writing, voting and the result of a duel."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import update

from app.modules.duels import service
from app.modules.duels.models import Duel
from app.modules.users.models import Role, User
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind
from tests.api.conftest import World
from tests.api.test_communities import API
from tests.api.test_contests import code, someone
from tests.api.test_honours import earned, honours, writer

DUELS = f"{API}/duels"
TEXT = "Тихий вечір пада на старі дахи і мовчить"


async def verify(world: World, user_id: str) -> None:
    async with world.database.session() as session:
        await session.execute(
            update(User).where(User.id == uuid.UUID(user_id)).values(email_verified_at=datetime.now(UTC))
        )
        await session.commit()


async def pair(world: World) -> tuple[httpx.AsyncClient, dict[str, Any], httpx.AsyncClient, dict[str, Any]]:
    one, two = world.client, world.other_client()
    first = await writer(world, one, "a@example.com", "Ада")
    second = await writer(world, two, "b@example.com", "Богдан")
    for me in (first, second):
        await verify(world, me["id"])
    return one, first, two, second


async def challenge(client: httpx.AsyncClient, slug: str, theme: str = "Перший сніг") -> str:
    response = await client.post(DUELS, json={"opponent_slug": slug, "theme": theme})
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def end_voting(world: World, duel_id: str) -> str:
    async with world.database.session() as session:
        duel = await session.get(Duel, uuid.UUID(duel_id))
        assert duel is not None
        past = datetime.now(UTC) - timedelta(minutes=1)
        duel.writing_close_at, duel.voting_close_at = past - timedelta(minutes=1), past
        await session.commit()
        return await service.close(session, duel.id)


async def fight(one: httpx.AsyncClient, two: httpx.AsyncClient, duel: str) -> None:
    assert (await two.post(f"{DUELS}/{duel}/accept")).status_code == 200
    for client in (one, two):
        sent = await client.put(f"{DUELS}/{duel}/text", json={"title": "Сніг", "body": TEXT})
        assert sent.status_code == 200, sent.text


async def test_a_challenge_is_private_until_accepted_and_texts_sealed_until_voting(world: World) -> None:
    one, first, two, second = await pair(world)
    assert code(await one.post(DUELS, json={"opponent_slug": first["slug"], "theme": "Тема"}))[0] == 422
    duel = await challenge(one, second["slug"])
    assert code(await one.post(DUELS, json={"opponent_slug": second["slug"], "theme": "Ще раз"}))[0] == 409

    stranger = world.other_client()
    assert (await stranger.get(f"{DUELS}/{duel}")).status_code == 404
    assert (await one.post(f"{DUELS}/{duel}/accept")).status_code == 403
    notes = (await two.get(f"{API}/notifications")).json()
    assert [n["kind"] for n in notes] == ["duel_challenge"]

    assert (await two.post(f"{DUELS}/{duel}/accept")).json()["phase"] == "writing"
    assert (await two.post(f"{DUELS}/{duel}/accept")).status_code == 409
    sent = await one.put(f"{DUELS}/{duel}/text", json={"title": "Мій", "body": TEXT})
    assert sent.status_code == 200
    seen = (await two.get(f"{DUELS}/{duel}")).json()
    assert seen["texts"] == [] and seen["submitted"] == [first["slug"]]

    done = await two.put(f"{DUELS}/{duel}/text", json={"title": "Твій", "body": TEXT})
    assert done.json()["phase"] == "voting"
    assert len((await stranger.get(f"{DUELS}/{duel}")).json()["texts"]) == 2

    # Until the first vote a text may still change, and the voting keeps its deadline.
    assert done.json()["can_edit"] is True
    edited = await one.put(f"{DUELS}/{duel}/text", json={"title": "Краще", "body": TEXT})
    assert edited.status_code == 200
    assert edited.json()["voting_close_at"] == done.json()["voting_close_at"]
    async with someone(world, "r@example.com", "Читач") as reader:
        await reader.post(f"{DUELS}/{duel}/vote", json={"author_slug": second["slug"]})
    assert (await one.get(f"{DUELS}/{duel}")).json()["can_edit"] is False
    late = await one.put(f"{DUELS}/{duel}/text", json={"title": "Пізно", "body": TEXT})
    assert code(late) == (409, "voted")


async def test_readers_choose_once_and_the_winner_is_recorded_once(world: World) -> None:
    one, first, two, second = await pair(world)
    duel = await challenge(one, second["slug"])
    await fight(one, two, duel)
    mine = {"author_slug": first["slug"]}
    assert (await one.post(f"{DUELS}/{duel}/vote", json=mine)).status_code == 403

    for n in range(3):
        async with someone(world, f"r{n}@example.com", f"Читач {n}") as reader:
            voted = await reader.post(f"{DUELS}/{duel}/vote", json=mine)
            assert voted.status_code == 200, voted.text
            live = voted.json()
            assert live["votes"] == {first["slug"]: n + 1, second["slug"]: 0}
            assert (live["outcome"], live["winner"]) == (None, None)
            assert (await reader.post(f"{DUELS}/{duel}/vote", json=mine)).status_code == 409

    assert await end_voting(world, duel) == "win"
    result = (await one.get(f"{DUELS}/{duel}")).json()
    assert (result["phase"], result["outcome"], result["winner"]) == ("finished", "win", first["slug"])
    assert result["votes"] == {first["slug"]: 3, second["slug"]: 0}
    assert "Перша перемога в дуелі" in earned(await honours(one, first["slug"]))
    assert "Перша перемога в дуелі" not in earned(await honours(two, second["slug"]))
    async with world.database.session() as session:
        assert await service.close(session, uuid.UUID(duel)) == "nothing to do"


async def test_a_member_pays_once_to_see_who_voted_for_them(world: World) -> None:
    one, first, two, second = await pair(world)
    duel = await challenge(one, second["slug"])
    await fight(one, two, duel)
    url = f"{DUELS}/{duel}/voters"
    assert (await one.get(url)).json() == {"price": 2000, "count": 0, "voters": None}
    assert code(await one.post(url))[0] == 409  # nothing to show yet

    async with someone(world, "r@example.com", "Читач") as reader:
        await reader.post(f"{DUELS}/{duel}/vote", json={"author_slug": first["slug"]})
        assert (await reader.get(url)).status_code == 403
    assert code(await one.post(url)) == (409, "insufficient_funds")
    async with world.database.session() as session:
        await wallet.apply(
            session, uuid.UUID(first["id"]), 5000, TransactionKind.ADMIN_GRANT, "admin", "test-grant"
        )
        await session.commit()

    for _ in range(2):  # paid once
        bought = (await one.post(url)).json()
        assert [row["author"]["alias"] for row in bought["voters"]] == ["Читач"]
    assert (await one.get(url)).json() == bought
    assert (await one.get(f"{API}/me/wallet")).json()["balance"] == 3100  # with the welcome gift
    assert (await two.get(url)).json()["voters"] is None


async def test_silent_and_empty_duels_have_no_winner(world: World) -> None:
    one, first, two, second = await pair(world)
    quiet = await challenge(one, second["slug"])
    await fight(one, two, quiet)
    assert await end_voting(world, quiet) == "few_votes"

    alone = await challenge(one, second["slug"], "Друга спроба")
    assert (await two.post(f"{DUELS}/{alone}/accept")).status_code == 200
    await one.put(f"{DUELS}/{alone}/text", json={"title": "Сам", "body": TEXT})
    assert await end_voting(world, alone) == "no_contest"
    assert "Перша перемога в дуелі" not in earned(await honours(one, first["slug"]))


async def test_declining_cancelling_and_moderating(world: World) -> None:
    one, _, two, second = await pair(world)
    duel = await challenge(one, second["slug"])
    assert (await two.post(f"{DUELS}/{duel}/cancel")).status_code == 403
    assert (await one.post(f"{DUELS}/{duel}/cancel")).json()["phase"] == "cancelled"

    again = await challenge(one, second["slug"])
    assert (await two.post(f"{DUELS}/{again}/decline")).json()["phase"] == "declined"

    live = await challenge(one, second["slug"])
    assert (await two.post(f"{DUELS}/{live}/accept")).status_code == 200
    assert (await one.post(f"{DUELS}/{live}/cancel")).status_code == 403
    async with someone(world, "m@example.com", "Модератор") as moderator:
        await world.grant((await moderator.get(f"{API}/me")).json()["id"], Role.MODERATOR)
        assert (await moderator.post(f"{DUELS}/{live}/cancel")).json()["phase"] == "cancelled"
    assert (await world.other_client().get(f"{DUELS}/{live}")).status_code == 404
