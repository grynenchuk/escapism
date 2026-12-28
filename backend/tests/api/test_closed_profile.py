"""A closed page says that it is closed, not that nobody is there."""

from tests.api.conftest import World
from tests.api.test_communities import API, person


async def test_a_closed_profile_is_told_apart_from_a_missing_one(world: World) -> None:
    await person(world, world.client, "olena@example.com", "Олена", public=False)
    address = (await world.client.get(f"{API}/me")).json()["slug"]
    async with world.other_client() as stranger:
        found = await stranger.get(f"{API}/authors/{address}")
        assert found.status_code == 404 and "profile_closed" in found.text
        missing = await stranger.get(f"{API}/authors/nobody-here")
        assert missing.status_code == 404 and "profile_closed" not in missing.text
