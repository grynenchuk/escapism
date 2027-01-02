"""The discussions page: newest, gathering attention, and what friends take part in."""

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import event, text

from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_author_page import seed_author
from tests.api.test_communities import person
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


async def test_own_view_keeps_what_one_began_or_answered_by_the_latest_word(world: World) -> None:
    writer = world.client
    await publish_profile(world, "Марта", "marta@example.com")
    ids = {name: await _topic(writer, name) for name in ("Верлібр", "Сонет", "Хоку")}
    async with world.other_client() as me:
        await world.register("lesia@example.com", alias="Леся", client=me)
        await me.patch(f"{API}/me", json={"is_public": True})
        assert await _listed(me, view="mine") == []
        for name in ("Верлібр", "Сонет"):
            answer = {"body": "Згодна", "parent_id": ids[name]}
            assert (await me.post(f"{API}/posts", json=answer)).status_code == 201
        assert await _listed(me, view="mine") == ["Сонет", "Верлібр"]
        # Somebody's later answer brings the conversation back to the top.
        await writer.post(f"{API}/posts", json={"body": "Дякую", "parent_id": ids["Верлібр"]})
        assert await _listed(me, view="mine") == ["Верлібр", "Сонет"]
        first = (await me.get(f"{API}/discussions", params={"view": "mine", "limit": 1})).json()
        assert await _listed(me, view="mine", limit=1, before=first["next"]) == ["Сонет"]
    assert await _listed(writer, view="mine") == ["Верлібр", "Сонет", "Хоку"]
    async with world.other_client() as guest:
        assert await _listed(guest, view="mine") == []


async def test_search_looks_in_topics_texts_and_writers(world: World) -> None:
    writer = world.client
    await publish_profile(world, "Марта", "marta@example.com")
    for topic, body in (("Верлібр", "Чи потрібна рима"), ("Сонет", "Знижка 100% ритму"), ("Хоку", "Тиша")):
        sent = await writer.post(f"{API}/posts", json={"body": body, "topic": topic})
        assert sent.status_code == 201, sent.text
    assert await _listed(writer, q="верлі") == ["Верлібр"]
    assert await _listed(writer, q="РИМА", view="friends") == ["Верлібр"]
    assert await _listed(writer, q="100%") == ["Сонет"]
    assert await _listed(writer, q="%") == ["Сонет"]
    assert await _listed(writer, q="марта") == ["Хоку", "Сонет", "Верлібр"]
    assert await _listed(writer, q="марта", about="works") == []
    assert await _listed(writer, q="нічого такого") == []


async def test_points_for_breaking_the_rules_silence_for_a_while(world: World) -> None:
    offender = await person(world, world.client, "author@example.com", "Автор")
    async with world.other_client() as moderator:
        mod = await person(world, moderator, "mod@example.com", "Модератор")
        await world.grant(mod["id"], Role.MODERATOR)
        url = f"{API}/admin/users/{offender['id']}/violations"
        # Nobody judges themselves or without the right.
        assert (await world.client.post(url, json={"points": 1, "reason": "Лайка"})).status_code == 403

        async def judge(points: int) -> dict[str, Any]:
            answer = await moderator.post(url, json={"points": points, "reason": "Лайка"})
            assert answer.status_code == 200, answer.text
            judged: dict[str, Any] = answer.json()
            return judged

        async def write_post() -> int:
            return (
                await world.client.post(f"{API}/posts", json={"body": "Рядок", "topic": "Зима"})
            ).status_code

        warned = await judge(0)
        assert (warned["points"], warned["silent_until"]) == (0, None)
        assert (await judge(2))["silent_until"] is None
        assert await write_post() == 201
        silenced = await judge(1)
        assert silenced["points"] == 3 and silenced["silent_until"] is not None
        assert await write_post() == 403

        lifted = await moderator.delete(f"{url}/{silenced['violations'][0]['id']}")
        assert lifted.status_code == 200, lifted.text
        assert lifted.json()["points"] == 2 and lifted.json()["silent_until"] is None
        assert await write_post() == 201
    news = (await world.client.get(f"{API}/notifications")).json()
    assert {"moderation", "moderation_lifted"} <= {row["kind"] for row in news}


async def test_a_deep_thread_opens_with_all_it_answers_and_a_steady_total(world: World) -> None:
    author, _ = await seed_author(world)
    work = (await world.client.get(f"{API}/authors/{author}")).json()["works"]["items"][0]["slug"]

    async def say(body: str, **values: Any) -> str:
        response = await world.client.post(f"{API}/posts", json={"body": body, **values})
        assert response.status_code == 201, response.text
        return str(response.json()["id"])

    top = await say("0", work_slug=work)
    await say("інший", work_slug=work)
    parent, chain = top, [top]
    for depth in range(1, 6):
        parent = await say(str(depth), parent_id=parent)
        chain.append(parent)
    queries: list[str] = []

    def heard(_c: Any, _u: Any, statement: str, *_rest: Any) -> None:
        queries.append(statement)

    engine = world.api.state.database.engine.sync_engine
    event.listen(engine, "before_cursor_execute", heard)
    asked: list[int] = []
    for deep in (1, 5):
        queries.clear()
        thread = (await world.client.get(f"{API}/posts/{chain[deep]}")).json()
        assert [item["id"] for item in thread["ancestors"]] == chain[:deep]
        asked.append(len(queries))
        # A card of the work is shown, never its text.
        assert not [one for one in queries if "works_1.body" in one]
    event.remove(engine, "before_cursor_execute", heard)
    assert asked[1] <= asked[0], "every further answer above costs a query"

    # Two comments and the answer to one of them, in any order and on any page.
    for query in ("sort=top", "sort=new", "sort=new&limit=1"):
        page = (await world.client.get(f"{API}/works/{work}/discussion?{query}")).json()
        assert page["total"] == 3
