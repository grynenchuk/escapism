"""Stories of published works, with likes and comments."""

from typing import Any

import httpx
import pytest
from pydantic import ValidationError
from sqlalchemy import text

from app.core.config import get_settings
from app.modules.stories.schemas import StoryLink
from tests.api.conftest import World

API = "/api/v1"


async def story(world: World) -> dict[str, Any]:
    await world.register("lina@example.com", alias="Ліна")
    await world.client.patch(f"{API}/me", json={"is_public": True})
    work = (await world.client.post(f"{API}/me/works", json={"format": "post", "title": "Сад"})).json()
    await world.client.post(f"{API}/manage/works/{work['id']}/publish")
    response = await world.client.post(f"{API}/stories", json={"work_slug": work["slug"]})
    assert response.status_code == 201, response.text
    created: dict[str, Any] = response.json()
    return created


async def test_a_story_is_liked_once_and_commented(world: World) -> None:
    url = f"{API}/stories/{(await story(world))['id']}"
    async with world.other_client() as reader:
        await world.register("reader@example.com", alias="Читач", client=reader)
        for _ in range(2):
            assert (await reader.put(f"{url}/like")).status_code == 204
        seen = (await reader.get(f"{API}/stories")).json()[0]
        assert (seen["likes"], seen["liked"], seen["comments"]) == (1, True, 0)

        # A comment is signed, so it needs an open profile.
        assert (await reader.post(f"{url}/comments", json={"body": "Гарно"})).status_code == 403
        await reader.patch(f"{API}/me", json={"is_public": True})
        assert (await reader.post(f"{url}/comments", json={"body": "  "})).status_code == 422
        mine = (await reader.post(f"{url}/comments", json={"body": "Гарно"})).json()
        assert mine["author"]["alias"] == "Читач"

        assert (await reader.delete(f"{url}/like")).status_code == 204
        seen = (await reader.get(f"{API}/stories")).json()[0]
        assert (seen["likes"], seen["liked"], seen["comments"]) == (0, False, 1)

    # The story's owner may tidy it.
    listed = (await world.client.get(f"{url}/comments")).json()
    assert [(item["body"], item["can_delete"]) for item in listed] == [("Гарно", True)]
    assert (await world.client.delete(f"{url}/comments/{mine['id']}")).status_code == 204
    assert (await world.client.get(f"{url}/comments")).json() == []


async def test_only_the_writer_or_the_owner_removes_a_comment_and_nothing_outlives_the_story(
    world: World,
) -> None:
    created = await story(world)
    url = f"{API}/stories/{created['id']}"
    mine = (await world.client.post(f"{url}/comments", json={"body": "Моє"})).json()
    async with world.other_client() as reader:
        await world.register("reader@example.com", alias="Читач", client=reader)
        assert (await reader.delete(f"{url}/comments/{mine['id']}")).status_code == 404
        assert (await world.client.delete(url)).status_code == 204
        assert (await reader.put(f"{url}/like")).status_code == 404
        assert (await reader.get(f"{url}/comments")).status_code == 404


async def test_a_story_carries_a_web_link_and_a_styled_text(world: World) -> None:
    created = await story(world)
    url = f"{API}/stories/{created['id']}"
    link = {"url": "https://example.com/book", "label": "Моя книжка"}
    styled = {"text": "Нова\nглава", "font": "book", "align": "left"}
    changed = (await world.client.patch(url, json={"link": link, "texts": [styled]})).json()
    assert changed["link"] == link
    assert (changed["texts"][0]["font"], changed["texts"][0]["align"]) == ("book", "left")

    for bad in ("javascript:alert(1)", "https://a@example.com", "https://localhost", "example.com"):
        assert (await world.client.patch(url, json={"link": {"url": bad}})).status_code == 422, bad

    # Left out, the link stays; null takes it away.
    assert (await world.client.patch(url, json={"caption": "Так"})).json()["link"] == link
    assert (await world.client.patch(url, json={"link": None})).json()["link"] is None


def test_a_story_may_lead_to_the_sites_own_address_even_without_a_dot() -> None:
    assert StoryLink(url=f"{get_settings().site_url}/posts/1").url
    with pytest.raises(ValidationError):
        StoryLink(url="http://elsewhere/posts/1")


async def test_only_the_owner_learns_who_looked_and_closed_profiles_stay_unnamed(world: World) -> None:
    url = f"{API}/stories/{(await story(world))['id']}"
    # The owner's own look is not counted.
    assert (await world.client.put(f"{url}/view")).status_code == 204
    assert (await world.client.get(f"{url}/views")).json() == {"viewers": [], "closed": 0}

    async with world.other_client() as reader, world.other_client() as quiet:
        await world.register("reader@example.com", alias="Читач", client=reader)
        await reader.patch(f"{API}/me", json={"is_public": True})
        await world.register("quiet@example.com", alias="Тихий", client=quiet)
        for client in (reader, reader, quiet):
            assert (await client.put(f"{url}/view")).status_code == 204

        assert (await reader.get(f"{url}/views")).status_code == 403
        assert (await reader.get(f"{API}/stories")).json()[0]["views"] is None

    listed = (await world.client.get(f"{url}/views")).json()
    assert [item["author"]["alias"] for item in listed["viewers"]] == ["Читач"]
    assert listed["viewers"][0]["viewed_at"] is not None
    assert listed["closed"] == 1
    assert (await world.client.get(f"{API}/stories")).json()[0]["views"] == 2


async def test_a_viewer_who_hides_being_here_is_named_without_the_time(world: World) -> None:
    url = f"{API}/stories/{(await story(world))['id']}"
    async with world.other_client() as reader:
        await world.register("reader@example.com", alias="Читач", client=reader)
        async with world.database.session() as session:
            await session.execute(text("update app.profiles set premium_until = now() + interval '1 day'"))
            await session.commit()
        hidden = await reader.patch(f"{API}/me", json={"is_public": True, "hide_online": True})
        assert hidden.status_code == 200, hidden.text
        assert (await reader.put(f"{url}/view")).status_code == 204
    [viewer] = (await world.client.get(f"{url}/views")).json()["viewers"]
    assert (viewer["author"]["alias"], viewer["viewed_at"]) == ("Читач", None)


async def told(client: httpx.AsyncClient) -> list[tuple[str, int, str]]:
    notes = (await client.get(f"{API}/notifications")).json()
    return [
        (note["kind"], note["count"], note["note"]) for note in notes if note["kind"].startswith("story_")
    ]


async def test_likes_comments_and_answers_are_told_to_whom_they_concern(world: World) -> None:
    created = await story(world)
    url = f"{API}/stories/{created['id']}"
    async with world.other_client() as reader, world.other_client() as other:
        for client, name in ((reader, "Читач"), (other, "Інша")):
            await world.register(f"{name}@example.com", alias=name, client=client)
            await client.patch(f"{API}/me", json={"is_public": True})
            await client.put(f"{url}/like")
        # One's own like and comment are news to nobody.
        await world.client.put(f"{url}/like")
        assert await told(world.client) == [("story_like", 2, "")]
        note = (await world.client.get(f"{API}/notifications")).json()[0]
        assert note["link"] == f"/reader?story={created['id']}"
        assert {person["alias"] for person in note["actors"]} == {"Читач", "Інша"}

        # A like taken back takes its notification with it; the same one put twice is told once.
        await other.delete(f"{url}/like")
        await world.client.post(f"{API}/notifications/read", json={})
        await reader.put(f"{url}/like")
        assert await told(world.client) == [("story_like", 1, "")]

        said = (await reader.post(f"{url}/comments", json={"body": "Гарно"})).json()
        assert ("story_comment", 1, "Гарно") in await told(world.client)
        slug = said["author"]["slug"]
        # An answer is told to the person answered, and as a comment to whoever made the story.
        answer = (await other.post(f"{url}/comments", json={"body": f"@{slug} Так"})).json()
        assert await told(reader) == [("story_reply", 1, f"@{slug} Так")]
        assert ("story_comment", 2, f"@{slug} Так") in await told(world.client)
        # Somebody who has said nothing here is not called by name.
        await reader.post(f"{url}/comments", json={"body": f"@{answer['author']['slug']}-ні привіт"})
        assert await told(other) == []

        await other.delete(f"{url}/comments/{answer['id']}")
        assert await told(reader) == []
        assert (await world.client.delete(url)).status_code == 204
        assert await told(world.client) == []


async def test_people_named_on_a_story_and_under_it_are_told(world: World) -> None:
    async with world.other_client() as reader, world.other_client() as other:
        slugs = []
        for client, name in ((reader, "Читач"), (other, "Інша")):
            person = await world.register(f"{name}@example.com", alias=name, client=client)
            await client.patch(f"{API}/me", json={"is_public": True})
            slugs.append(person["slug"])

        async def mentions(client: httpx.AsyncClient) -> list[tuple[str, str]]:
            notes = (await client.get(f"{API}/notifications")).json()
            return [(n["note"], n["link"]) for n in notes if n["kind"] == "mention"]

        created = await story(world)
        url, link = f"{API}/stories/{created['id']}", f"/reader?story={created['id']}"
        words = {"texts": [{"text": f"З @{slugs[0]}"}], "caption": "Сад"}
        assert (await world.client.patch(url, json=words)).status_code == 200
        assert await mentions(reader) == [(f"З @{slugs[0]}\nСад", link)]
        # Someone added later is told, and whoever was there is not told again.
        await world.client.patch(url, json={"caption": f"і @{slugs[1]}"})
        assert len(await mentions(reader)) == 1 and len(await mentions(other)) == 1

        body = {"body": f"@{slugs[1]}, поглянь"}
        said = (await reader.post(f"{url}/comments", json=body)).json()
        assert (body["body"], f"{link}&talk=1") in await mentions(other)
        await reader.delete(f"{url}/comments/{said['id']}")
        assert len(await mentions(other)) == 1
        await world.client.delete(url)
        assert await mentions(reader) == [] and await mentions(other) == []


async def test_a_text_is_stretched_and_turned_within_limits(world: World) -> None:
    await world.register("lina@example.com", alias="Ліна")
    text = {"text": "Сніг", "scale": 2.5, "angle": -30, "font": "verse"}
    made = await world.client.post(f"{API}/stories", json={"texts": [text], "background": "night"})
    assert made.status_code == 201, made.text
    assert text.items() <= made.json()["texts"][0].items() and made.json()["background"] == "night"
    for wrong in ({"scale": 9}, {"angle": 200}, {"font": "comic"}):
        assert (await world.client.post(f"{API}/stories", json={"texts": [text | wrong]})).status_code == 422


async def test_the_owner_sees_which_viewers_liked_the_story(world: World) -> None:
    url = f"{API}/stories/{(await story(world))['id']}"
    async with world.other_client() as fan, world.other_client() as passerby:
        for client, mail, alias in ((fan, "fan@example.com", "Фан"), (passerby, "by@example.com", "Гість")):
            await world.register(mail, alias=alias, client=client)
            await client.patch(f"{API}/me", json={"is_public": True})
            assert (await client.put(f"{url}/view")).status_code == 204
        assert (await fan.put(f"{url}/like")).status_code == 204
    viewers = (await world.client.get(f"{url}/views")).json()["viewers"]
    assert [(row["author"]["alias"], row["liked"]) for row in viewers] == [("Фан", True), ("Гість", False)]
