"""Likes and saves of a work: private to the reader, kept by the server."""

from tests.api.conftest import World
from tests.api.test_communities import API, person


async def test_marks_are_personal_and_repeatable(world: World) -> None:
    await person(world, world.client, "author@example.com", "Автор")
    created = await world.client.post(f"{API}/me/works", json={"format": "post", "title": "Вірш"})
    work = created.json()
    await world.client.patch(f"{API}/manage/works/{work['id']}", json={"body": "Рядок"})
    async with world.other_client() as reader, world.other_client() as guest:
        await person(world, reader, "lesia@example.com", "Леся", public=False)
        url = f"{API}/works/{work['slug']}"
        # A draft is nobody's to mark.
        assert (await reader.put(f"{url}/like")).status_code == 404
        assert (await world.client.post(f"{API}/manage/works/{work['id']}/publish")).status_code == 200

        assert (await reader.get(f"{url}/marks")).json() == {"liked": False, "saved": False}
        for _ in range(2):
            assert (await reader.put(f"{url}/like")).status_code == 204
        assert (await reader.get(f"{url}/marks")).json() == {"liked": True, "saved": False}
        assert (await reader.put(f"{url}/save")).status_code == 204
        assert (await world.client.get(f"{url}/marks")).json() == {"liked": False, "saved": False}
        for _ in range(2):
            assert (await reader.delete(f"{url}/like")).status_code == 204
        assert (await reader.get(f"{url}/marks")).json() == {"liked": False, "saved": True}
        assert (await reader.delete(f"{url}/save")).status_code == 204

        assert (await guest.get(f"{url}/marks")).status_code == 401
        assert (await guest.put(f"{url}/like")).status_code == 401
