"""The discussions page: newest, gathering attention, and what friends take part in."""

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import text

from tests.api.conftest import World
from tests.api.test_follows import publish_profile

API = "/api/v1"


async def _topic(client: httpx.AsyncClient, topic: str) -> str:
    response = await client.post(f"{API}/posts", json={"body": topic, "topic": topic})
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def _listed(client: httpx.AsyncClient, **params: Any) -> list[str]:
    response = await client.get(f"{API}/discussions", params=params)
    assert response.status_code == 200, response.text
    return [item["topic"] for item in response.json()["items"]]


async def test_friends_view_shows_only_what_friends_took_part_in(world: World) -> None:
    writer = world.client
    await publish_profile(world, "Марта", "marta@example.com")
    ids = {name: await _topic(writer, name) for name in ("Верлібр", "Сонет", "Хоку")}
    async with world.other_client() as friend, world.other_client() as stranger, world.other_client() as me:
        await world.register("ivan@example.com", alias="Іван", client=friend)
        slug = (await friend.patch(f"{API}/me", json={"is_public": True})).json()["slug"]
        await world.register("oleh@example.com", alias="Олег", client=stranger)
        await stranger.patch(f"{API}/me", json={"is_public": True})
        await world.register("lesia@example.com", alias="Леся", client=me)

        assert (await friend.put(f"{API}/posts/{ids['Верлібр']}/like")).status_code == 204
        reply = {"body": "Згоден", "parent_id": ids["Верлібр"]}
        assert (await friend.post(f"{API}/posts", json=reply)).status_code == 201
        assert (await friend.put(f"{API}/posts/{ids['Хоку']}/like")).status_code == 204
        assert (await stranger.put(f"{API}/posts/{ids['Сонет']}/like")).status_code == 204

        assert await _listed(me, view="friends") == []
        await me.put(f"{API}/follows/{slug}")
        page = (await me.get(f"{API}/discussions", params={"view": "friends"})).json()
        # By the friend's latest act; one who answered and reacted is named once, for the answer.
        told = [
            (item["topic"], [one["action"] for one in item["friends"]["people"]], item["friends"]["count"])
            for item in page["items"]
        ]
        assert told == [("Хоку", ["liked"], 1), ("Верлібр", ["replied"], 1)]

        first = (await me.get(f"{API}/discussions", params={"view": "friends", "limit": 1})).json()
        assert first["next"] is not None
        assert await _listed(me, view="friends", limit=1, before=first["next"]) == ["Верлібр"]
        assert await _listed(me, view="friends", about="works") == []

        # One who hides their profile is no longer told about.
        await friend.patch(f"{API}/me", json={"is_public": False})
        assert await _listed(me, view="friends") == []
    async with world.other_client() as guest:
        assert await _listed(guest, view="friends") == []


async def test_trending_weighs_other_people_and_fades(world: World) -> None:
    writer = world.client
    await publish_profile(world, "Марта", "marta@example.com")
    ids = {name: await _topic(writer, name) for name in ("Давнє", "Живе", "Тихе", "Своє")}
    # Talking to oneself gathers nothing.
    await writer.post(f"{API}/posts", json={"body": "І ще", "parent_id": ids["Своє"]})
    async with world.other_client() as reader, world.other_client() as other:
        await world.register("lesia@example.com", alias="Леся", client=reader)
        await reader.patch(f"{API}/me", json={"is_public": True})
        await world.register("ivan@example.com", alias="Іван", client=other)
        for client in (reader, other):
            assert (await client.put(f"{API}/posts/{ids['Давнє']}/like")).status_code == 204
        async with world.database.session() as session:
            await session.execute(
                text("update app.post_likes set created_at = :at"),
                {"at": datetime.now(UTC) - timedelta(days=12)},
            )
            await session.commit()
        assert (await reader.put(f"{API}/posts/{ids['Живе']}/like")).status_code == 204
        assert await _listed(reader, view="trending") == ["Живе", "Давнє"]
        await reader.post(f"{API}/posts", json={"body": "Цікаво", "parent_id": ids["Тихе"]})
        assert await _listed(reader, view="trending") == ["Тихе", "Живе", "Давнє"]
        assert await _listed(reader, view="trending", about="works") == []
        assert await _listed(reader, about="topics") == ["Своє", "Тихе", "Живе", "Давнє"]
