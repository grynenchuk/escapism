"""Open challenges: anyone may answer, the first one does, and then it is an ordinary duel."""

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from app.modules.duels.models import DuelCall
from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_communities import API
from tests.api.test_contests import code, someone
from tests.api.test_duels import DUELS, TEXT, challenge, pair, verify
from tests.api.test_honours import writer

CALLS = f"{DUELS}/calls"


async def call(client: httpx.AsyncClient, theme: str = "Перший сніг") -> str:
    response = await client.post(CALLS, json={"theme": theme, "message": "Хто сміливий?"})
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def listed(client: httpx.AsyncClient) -> list[dict[str, Any]]:
    return list((await client.get(CALLS)).json())


async def test_whoever_answers_becomes_the_rival_and_writing_starts(world: World) -> None:
    one, first, two, second = await pair(world)
    opened = await call(one)
    seen = await listed(world.other_client())
    assert [(row["id"], row["author"]["slug"], row["mine"]) for row in seen] == [
        (opened, first["slug"], False)
    ]
    assert (await listed(one))[0]["mine"] is True
    assert code(await one.post(f"{CALLS}/{opened}/accept")) == (422, "self_duel")

    duel = (await two.post(f"{CALLS}/{opened}/accept")).json()
    assert (duel["phase"], duel["theme"], duel["my_role"]) == ("writing", "Перший сніг", "opponent")
    assert (duel["challenger"]["slug"], duel["opponent"]["slug"]) == (first["slug"], second["slug"])
    assert await listed(one) == []
    notes = (await one.get(f"{API}/notifications")).json()
    assert [n["kind"] for n in notes] == ["duel_update"]
    for client in (one, two):
        sent = await client.put(f"{DUELS}/{duel['id']}/text", json={"title": "Сніг", "body": TEXT})
        assert sent.status_code == 200, sent.text
    assert sent.json()["phase"] == "voting"


async def test_of_two_who_answer_at_once_one_is_late(world: World) -> None:
    one, _, two, _ = await pair(world)
    three = world.other_client()
    await verify(world, (await writer(world, three, "c@example.com", "Віра"))["id"])
    opened = await call(one)
    both = await asyncio.gather(*(who.post(f"{CALLS}/{opened}/accept") for who in (two, three)))
    assert sorted(answer.status_code for answer in both) == [200, 404]


async def test_who_may_call_and_answer(world: World) -> None:
    one, _, two, second = await pair(world)
    opened = await call(one)
    async with world.other_client() as new:
        me = await world.register("new@example.com", alias="Новий", client=new)
        assert code(await new.post(CALLS, json={"theme": "Тема"})) == (403, "email_unverified")
        await verify(world, me["id"])
        assert code(await new.post(CALLS, json={"theme": "Тема"})) == (403, "profile_closed")
        assert code(await new.post(f"{CALLS}/{opened}/accept")) == (403, "profile_closed")
    await challenge(one, second["slug"], "Інша тема")
    assert code(await two.post(f"{CALLS}/{opened}/accept")) == (409, "duplicate")
    assert len(await listed(two)) == 1  # it still waits for somebody else

    for n in range(2):
        await call(one, f"Тема {n}")
    assert code(await one.post(CALLS, json={"theme": "Четверта"})) == (409, "too_many")


async def test_a_call_is_taken_back_expires_and_is_moderated(world: World) -> None:
    one, _, two, _ = await pair(world)
    opened = await call(one)
    assert (await two.delete(f"{CALLS}/{opened}")).status_code == 403
    assert (await one.delete(f"{CALLS}/{opened}")).status_code == 204
    assert (await two.post(f"{CALLS}/{opened}/accept")).status_code == 404

    old = await call(one)
    async with world.database.session() as session:
        row = await session.get(DuelCall, uuid.UUID(old))
        assert row is not None
        row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
        await session.commit()
    assert await listed(two) == []
    assert (await two.post(f"{CALLS}/{old}/accept")).status_code == 404

    rude = await call(one)
    async with someone(world, "m@example.com", "Модератор") as moderator:
        await world.grant((await moderator.get(f"{API}/me")).json()["id"], Role.MODERATOR)
        assert (await moderator.delete(f"{CALLS}/{rude}")).status_code == 204
    assert await listed(two) == []

    await call(one)
    assert (await one.patch(f"{API}/me", json={"is_public": False})).status_code == 200
    assert await listed(two) == []
