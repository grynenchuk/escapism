"""Stories of published works, with likes and comments."""

from typing import Any

import pytest
from pydantic import ValidationError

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
    text = {"text": "Нова\nглава", "font": "book", "align": "left"}
    changed = (await world.client.patch(url, json={"link": link, "texts": [text]})).json()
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
