"""The works that carry a tag: how the entries of an event are listed."""

from tests.api.conftest import World
from tests.api.test_communities import API, person


async def test_the_catalogue_can_be_narrowed_to_one_tag(world: World) -> None:
    await person(world, world.client, "author@example.com", "Автор")
    for title, tags in (("Вікно", ["вікно2027"]), ("Інше", [])):
        work = (await world.client.post(f"{API}/me/works", json={"format": "post", "title": title})).json()
        url = f"{API}/manage/works/{work['id']}"
        await world.client.patch(url, json={"body": "Рядок", "tags": tags})
        assert (await world.client.post(f"{url}/publish")).status_code == 200

    async with world.other_client() as guest:
        for asked in ("вікно2027", "#Вікно2027"):
            found = (await guest.get(f"{API}/works", params={"tag": asked})).json()
            assert (found["total"], [one["title"] for one in found["items"]]) == (1, ["Вікно"])
        assert (await guest.get(f"{API}/works")).json()["total"] == 2
