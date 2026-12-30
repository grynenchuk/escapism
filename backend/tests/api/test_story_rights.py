"""Personal stories are their author's alone; a community's belong to its staff."""

from typing import Any

import httpx
import pytest

from app.modules.stories import router as stories_router
from tests.api.conftest import World
from tests.api.test_communities import API, PNG, community, person
from tests.api.test_contests import code, someone

STORIES = f"{API}/stories"
MP4 = b"\x00\x00\x00\x18ftypisom" + b"0" * 64
TEXT = {"texts": [{"text": "Привіт"}]}


async def upload(client: httpx.AsyncClient, data: bytes = PNG, kind: str = "image/png") -> httpx.Response:
    return await client.post(f"{STORIES}/media", content=data, headers={"Content-Type": kind})


async def publish(client: httpx.AsyncClient, **body: Any) -> httpx.Response:
    return await client.post(STORIES, json={**TEXT, **body})


async def test_a_personal_story_is_made_changed_and_removed_by_its_author_only(world: World) -> None:
    me = await person(world, world.client, "lina@example.com", "Ліна")
    file = await upload(world.client)
    assert file.status_code == 201, file.text
    created = await publish(world.client, media_id=file.json()["id"])
    assert created.status_code == 201, created.text
    story = created.json()
    assert story["community"] is None and story["author"]["slug"] == me["slug"]
    assert story["can_edit"] and story["can_delete"] and not story["seen"]
    url = f"{STORIES}/{story['id']}"

    async with someone(world, "other@example.com", "Інший") as other:
        # Nobody can publish in another's name: there is no field to say so.
        assert (await publish(other, user_id=me["id"])).status_code == 422
        assert code(await publish(other, media_id=file.json()["id"])) == (422, "bad_media")
        assert code(await other.patch(url, json={"caption": "Моє"})) == (403, "not_yours")
        assert code(await other.delete(url)) == (403, "not_yours")
        assert (await other.put(f"{url}/view")).status_code == 204
        assert (await other.get(STORIES)).json()[0]["seen"] is True
        assert (await other.get(file.json()["url"])).status_code == 200
    assert (await world.client.get(STORIES)).json()[0]["seen"] is False

    changed = await world.client.patch(url, json={"caption": "Новий підпис", "media_id": None})
    assert changed.status_code == 200, changed.text
    assert changed.json()["media"] is None and changed.json()["caption"] == "Новий підпис"
    assert code(await world.client.patch(url, json={"texts": []})) == (422, "empty_story")
    assert (await world.client.get(file.json()["url"])).status_code == 404
    assert (await world.client.delete(url)).status_code == 204
    assert (await world.client.get(STORIES)).json() == []


async def test_a_community_story_belongs_to_the_staff_of_that_community(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    home = (await community(world.client))["slug"]
    elsewhere_owner = "second@example.com"
    async with (
        someone(world, "mod@example.com", "Модератор") as mod,
        someone(world, "member@example.com", "Учасник") as member,
        someone(world, elsewhere_owner, "Сусід") as neighbour,
    ):
        elsewhere = (await community(neighbour, name="Сусіди"))["slug"]
        for client in (mod, member):
            assert (await client.put(f"{API}/communities/{home}/membership")).status_code == 200
        mod_slug = (await mod.get(f"{API}/me")).json()["slug"]
        role = f"{API}/communities/{home}/members/{mod_slug}"
        assert (await world.client.patch(role, json={"role": "moderator"})).status_code == 200

        assert code(await publish(member, community_slug=home)) == (403, "not_staff")
        assert code(await publish(mod, community_slug=elsewhere)) == (403, "not_staff")
        owners = (await publish(world.client, community_slug=home)).json()
        mods = await publish(mod, community_slug=home)
        assert mods.status_code == 201, mods.text
        assert mods.json()["community"]["slug"] == home
        url = f"{STORIES}/{mods.json()['id']}"

        # Staff manage each other's community stories; a member does not.
        assert (await mod.patch(f"{STORIES}/{owners['id']}", json={"caption": "Оновлено"})).status_code == 200
        assert code(await member.delete(url)) == (403, "not_yours")
        # So is the list of those who looked.
        assert (await member.put(f"{url}/view")).status_code == 204
        assert code(await member.get(f"{url}/views")) == (403, "not_yours")
        looked = (await world.client.get(f"{url}/views")).json()
        assert len(looked["viewers"]) + looked["closed"] == 1
        # A community's staff have no power over someone's own story.
        own = (await publish(member)).json()
        assert code(await mod.delete(f"{STORIES}/{own['id']}")) == (403, "not_yours")

        assert (await world.client.patch(role, json={"role": "member"})).status_code == 200
        assert code(await mod.patch(url, json={"caption": "Ще"})) == (403, "not_yours")
        assert code(await mod.delete(url)) == (403, "not_yours")
        assert code(await publish(mod, community_slug=home)) == (403, "not_staff")
        assert (await world.client.delete(url)).status_code == 204

        mine = (await member.get(STORIES, params={"community": home})).json()
        assert [item["id"] for item in mine] == [owners["id"]]


async def test_a_private_community_keeps_its_stories_and_their_files(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Closed for now, see `VIDEO_UPLOADS`; those published before are still kept and played.
    monkeypatch.setattr(stories_router, "VIDEO_UPLOADS", True)
    await person(world, world.client, "owner@example.com", "Марта")
    home = (await community(world.client, privacy="private"))["slug"]
    file = (await upload(world.client, MP4, "video/mp4")).json()
    story = (await publish(world.client, community_slug=home, media_id=file["id"])).json()
    async with someone(world, "out@example.com", "Чужий") as outsider:
        assert (await outsider.get(STORIES)).json() == []
        assert (await outsider.get(file["url"])).status_code == 404
        assert (await outsider.put(f"{STORIES}/{story['id']}/like")).status_code == 404
    part = await world.client.get(file["url"], headers={"Range": "bytes=0-3"})
    assert part.status_code == 206 and part.content == MP4[:4]
    assert part.headers["content-range"] == f"bytes 0-3/{len(MP4)}"


async def test_only_pictures_and_videos_are_taken(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    # Closed for now, see `VIDEO_UPLOADS`; those published before are still kept and played.
    monkeypatch.setattr(stories_router, "VIDEO_UPLOADS", True)
    await person(world, world.client, "lina@example.com", "Ліна")
    assert code(await upload(world.client, b"<html>", "image/png")) == (422, "bad_image")
    assert code(await upload(world.client, PNG, "video/mp4")) == (422, "bad_video")
    # The posts' own upload still takes no video.
    refused = await world.client.post(f"{API}/media", content=MP4, headers={"Content-Type": "video/mp4"})
    assert refused.status_code == 422
