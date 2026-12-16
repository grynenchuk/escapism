"""One-way follows: following, the two lists, people search, and what a visitor may see."""

from tests.api.conftest import World

API = "/api/v1"


async def publish_profile(world: World, alias: str, address: str) -> str:
    """Opens a profile on the given client and returns its address."""
    me = await world.register(address, alias=alias)
    response = await world.client.patch(f"{API}/me", json={"is_public": True})
    assert response.status_code == 200, response.text
    return str(me["slug"])


async def test_following_is_one_way_and_the_lists_agree(world: World) -> None:
    author = await publish_profile(world, "Марта Вітер", "marta@example.com")
    async with world.other_client() as reader:
        reader_me = await world.register("lesia@example.com", alias="Леся", client=reader)

        assert (await reader.put(f"{API}/follows/{author}")).status_code == 204
        assert (await reader.put(f"{API}/follows/{author}")).status_code == 204  # idempotent

        page = (await reader.get(f"{API}/authors/{author}")).json()
        assert page["followers"] == 1
        assert page["following"] is True

        following = (await reader.get(f"{API}/me/following")).json()
        assert [item["slug"] for item in following["items"]] == [author]
        assert following["total"] == 1

        people = (await reader.get(f"{API}/people", params={"q": "марта"})).json()
        assert people == [{"alias": "Марта Вітер", "slug": author, "following": True, "appearance": {}}]

    # The author sees the reader in followers, and the reader does not follow the author back.
    followers = (await world.client.get(f"{API}/me/followers")).json()
    assert [item["slug"] for item in followers["items"]] == [reader_me["slug"]]
    assert (await world.client.get(f"{API}/me/following")).json()["total"] == 0


async def test_a_visitor_sees_the_count_but_not_the_follow_state(world: World) -> None:
    author = await publish_profile(world, "Марта Вітер", "marta@example.com")
    async with world.other_client() as reader:
        await world.register("lesia@example.com", alias="Леся", client=reader)
        await reader.put(f"{API}/follows/{author}")
    async with world.other_client() as visitor:
        page = (await visitor.get(f"{API}/authors/{author}")).json()
        assert page["followers"] == 1
        assert page["following"] is False


async def test_unfollowing_removes_the_follow(world: World) -> None:
    author = await publish_profile(world, "Марта Вітер", "marta@example.com")
    async with world.other_client() as reader:
        await world.register("lesia@example.com", alias="Леся", client=reader)
        await reader.put(f"{API}/follows/{author}")
        assert (await reader.delete(f"{API}/follows/{author}")).status_code == 204
        page = (await reader.get(f"{API}/authors/{author}")).json()
        assert page["followers"] == 0
        assert page["following"] is False


async def test_private_profiles_cannot_be_followed_and_nobody_follows_themselves(world: World) -> None:
    me = await world.register("marta@example.com", alias="Марта Вітер")
    assert (await world.client.put(f"{API}/follows/{me['slug']}")).status_code >= 400  # not public yet
    await world.client.patch(f"{API}/me", json={"is_public": True})
    response = await world.client.put(f"{API}/follows/{me['slug']}")
    assert response.status_code >= 400
    assert "self_follow" in response.text
