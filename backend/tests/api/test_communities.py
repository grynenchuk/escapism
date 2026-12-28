"""Communities: who may see, join and run one."""

from typing import Any

import httpx

from app.modules.users.models import Role
from tests.api.conftest import World

API = "/api/v1"
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32


async def person(
    world: World, client: httpx.AsyncClient, address: str, alias: str, *, public: bool = True
) -> dict[str, Any]:
    """Registers on this client, with an open profile unless asked otherwise."""
    me = await world.register(address, alias=alias, client=client)
    if public:
        response = await client.patch(f"{API}/me", json={"is_public": True})
        assert response.status_code == 200, response.text
    return dict(me)


async def community(client: httpx.AsyncClient, name: str = "Зграя", **values: Any) -> dict[str, Any]:
    response = await client.post(f"{API}/communities", json={"name": name, **values})
    assert response.status_code == 201, response.text
    return dict(response.json())


async def test_creating_needs_an_account_with_an_open_profile(world: World) -> None:
    async with world.other_client() as visitor:
        assert (await visitor.post(f"{API}/communities", json={"name": "Х"})).status_code == 401
    await person(world, world.client, "closed@example.com", "Тиха", public=False)
    response = await world.client.post(f"{API}/communities", json={"name": "Х"})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "profile_private"


async def test_a_public_community_is_listed_joined_and_left(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    made = await community(world.client, tags=["вірші", "вірші"], rules="Бути чемними")
    slug = made["slug"]
    assert slug.startswith("zghraia-") and made["my_role"] == "owner" and made["members_count"] == 1
    assert made["tags"] == ["вірші"] and made["language"] == "uk" and made["cover_url"] is None

    async with world.other_client() as reader, world.other_client() as visitor:
        me = await person(world, reader, "lesia@example.com", "Леся")
        assert (await visitor.get(f"{API}/communities")).json()["total"] == 1
        assert (await reader.get(f"{API}/communities", params={"mine": True})).json()["total"] == 0
        joined = (await reader.put(f"{API}/communities/{slug}/membership")).json()
        assert joined["my_status"] == "active" and joined["members_count"] == 2
        again = (await reader.put(f"{API}/communities/{slug}/membership")).json()
        assert again["members_count"] == 2
        listed = (await visitor.get(f"{API}/communities/{slug}/members")).json()
        assert [item["role"] for item in listed["items"]] == ["owner", "member"]
        assert listed["items"][1]["user"]["slug"] == me["slug"]
        assert (await reader.patch(f"{API}/communities/{slug}", json={"name": "Моя"})).status_code == 403
        assert (await reader.delete(f"{API}/communities/{slug}")).status_code == 403
        assert (await reader.delete(f"{API}/communities/{slug}/membership")).status_code == 204
        assert (await visitor.get(f"{API}/communities/{slug}")).json()["members_count"] == 1

    response = await world.client.delete(f"{API}/communities/{slug}/membership")
    assert response.status_code == 409 and response.json()["error"]["code"] == "owner_cannot_leave"
    assert (await world.client.delete(f"{API}/communities/{slug}")).status_code == 204
    assert (await world.client.get(f"{API}/communities/{slug}")).status_code == 404


async def test_the_catalogue_filters_by_the_categories_in_use(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    poems = (await community(world.client, "Римарі", category="Поезія"))["slug"]
    await community(world.client, "Оповідачі", category="Проза")
    await community(world.client, "Без теми")
    await community(world.client, "Таємна", category="Секрет", privacy="hidden")
    async with world.other_client() as visitor:
        assert (await visitor.get(f"{API}/communities/categories")).json() == ["Поезія", "Проза"]
        found = (await visitor.get(f"{API}/communities", params={"category": "Поезія"})).json()
        assert [item["slug"] for item in found["items"]] == [poems]


async def test_a_private_community_takes_requests_and_keeps_its_people_to_itself(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = (await community(world.client, privacy="private"))["slug"]
    base = f"{API}/communities/{slug}"

    async with world.other_client() as reader, world.other_client() as visitor:
        me = await person(world, reader, "lesia@example.com", "Леся")
        assert (await visitor.get(base)).status_code == 200  # the card is open
        assert (await visitor.get(f"{base}/members")).status_code == 404
        assert (await reader.put(f"{base}/membership")).json()["my_status"] == "pending"
        assert (await reader.get(f"{base}/members")).status_code == 404
        assert (await reader.get(f"{base}/members", params={"status": "pending"})).status_code == 404

        waiting = (await world.client.get(f"{base}/members", params={"status": "pending"})).json()
        assert [item["user"]["slug"] for item in waiting["items"]] == [me["slug"]]
        accepted = await world.client.patch(f"{base}/members/{me['slug']}", json={"status": "active"})
        assert accepted.status_code == 200 and accepted.json()["status"] == "active"
        assert (await reader.get(f"{base}/members")).json()["total"] == 2


async def test_a_hidden_community_does_not_exist_for_outsiders(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = (await community(world.client, privacy="hidden"))["slug"]
    base = f"{API}/communities/{slug}"

    async with world.other_client() as reader, world.other_client() as visitor:
        me = await person(world, reader, "lesia@example.com", "Леся")
        assert (await visitor.get(f"{API}/communities")).json()["total"] == 0
        for client in (reader, visitor):
            assert (await client.get(base)).status_code == 404
            assert (await client.get(f"{base}/members")).status_code == 404
        assert (await reader.put(f"{base}/membership")).status_code == 404

        invited = await world.client.post(f"{base}/invitations", json={"user_slug": me["slug"]})
        assert invited.json()["status"] == "invited", invited.text
        assert (await reader.get(base)).json()["my_status"] == "invited"
        assert (await reader.get(f"{API}/communities", params={"mine": True})).json()["total"] == 1
        forced = await world.client.patch(f"{base}/members/{me['slug']}", json={"status": "active"})
        assert forced.status_code == 409  # only they may accept
        assert (await reader.put(f"{base}/membership")).json()["my_status"] == "active"


async def test_roles_reach_only_downwards(world: World) -> None:
    owner = await person(world, world.client, "owner@example.com", "Марта")
    slug = (await community(world.client))["slug"]
    base = f"{API}/communities/{slug}"

    async with (
        world.other_client() as admin,
        world.other_client() as moderator,
        world.other_client() as other,
    ):
        first = await person(world, admin, "a@example.com", "Адміна")
        second = await person(world, moderator, "m@example.com", "Модерка")
        third = await person(world, other, "o@example.com", "Інша")
        for client in (admin, moderator, other):
            await client.put(f"{base}/membership")
        await world.client.patch(f"{base}/members/{first['slug']}", json={"role": "admin"})
        promoted = await admin.patch(f"{base}/members/{second['slug']}", json={"role": "moderator"})
        assert promoted.json()["role"] == "moderator", promoted.text

        for response in (
            await admin.patch(f"{base}/members/{third['slug']}", json={"role": "admin"}),
            await admin.delete(f"{base}/members/{owner['slug']}"),
            await moderator.patch(f"{base}/members/{third['slug']}", json={"role": "moderator"}),
            await moderator.delete(f"{base}/members/{first['slug']}"),
            await moderator.patch(base, json={"name": "Нова"}),
            await admin.patch(base, json={"privacy": "private"}),
            await other.delete(f"{base}/members/{second['slug']}"),
        ):
            assert response.status_code == 403, response.text
        assert (await admin.patch(base, json={"name": "Нова назва"})).json()["name"] == "Нова назва"

        blocked = await moderator.patch(f"{base}/members/{third['slug']}", json={"status": "blocked"})
        assert blocked.json()["status"] == "blocked"
        assert (await other.put(f"{base}/membership")).status_code == 403
        assert (await other.delete(f"{base}/membership")).status_code == 204  # the block stays
        assert (await other.put(f"{base}/membership")).status_code == 403
        assert (await moderator.delete(f"{base}/members/{third['slug']}")).status_code == 204
        assert (await other.put(f"{base}/membership")).json()["my_status"] == "active"


async def test_a_site_moderator_removes_even_a_hidden_community(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = (await community(world.client, privacy="hidden"))["slug"]
    async with world.other_client() as moderator:
        me = await person(world, moderator, "mod@example.com", "Мод")
        assert (await moderator.delete(f"{API}/communities/{slug}")).status_code == 404
        await world.grant(me["id"], Role.MODERATOR)
        assert (await moderator.delete(f"{API}/communities/{slug}")).status_code == 204


async def test_community_pictures_are_checked_replaced_and_hidden_with_it(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = (await community(world.client, privacy="hidden"))["slug"]
    base = f"{API}/communities/{slug}/images/avatar"

    async def upload(data: bytes, kind: str = "image/png") -> httpx.Response:
        return await world.client.post(base, content=data, headers={"Content-Type": kind})

    for response in (
        await upload(b"<svg/>"),
        await upload(PNG, "image/jpeg"),
        await upload(b""),
        await upload(PNG + b"0" * 900 * 1024),
    ):
        assert response.status_code == 422 and response.json()["error"]["code"] == "bad_image"

    first = (await upload(PNG)).json()["url"]
    second = (await upload(PNG + b"1")).json()["url"]
    assert first != second
    assert (await world.client.get(f"{API}/communities/{slug}")).json()["avatar_url"] == second
    picture = await world.client.get(second)
    assert picture.content == PNG + b"1" and picture.headers["content-type"] == "image/png"
    async with world.other_client() as visitor:
        assert (await visitor.get(second)).status_code == 404
    assert (await world.client.delete(base)).status_code == 204
    assert (await world.client.get(second)).status_code == 404


async def test_communities_are_ordered_as_the_reader_likes(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    first = (await community(world.client, "Яблуня"))["slug"]
    second = (await community(world.client, "абрикос"))["slug"]
    async with world.other_client() as reader:
        await person(world, reader, "reader@example.com", "Леся")
        for slug in (second, first):
            assert (await reader.put(f"{API}/communities/{slug}/membership")).status_code == 200
        async with world.other_client() as another:
            await person(world, another, "another@example.com", "Яна")
            await another.put(f"{API}/communities/{first}/membership")

        async def order(**query: str | bool) -> list[str]:
            page = (await reader.get(f"{API}/communities", params=query)).json()
            return [item["slug"] for item in page["items"]]

        assert await order() == [second, first]
        assert await order(sort="members") == [first, second]
        assert await order(sort="name") == [second, first]
        assert await order(sort="joined", mine=True) == [first, second]
        assert await order(sort="joined") == [second, first]
