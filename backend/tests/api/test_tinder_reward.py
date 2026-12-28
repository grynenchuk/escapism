"""The reward of the Literary Tinder: Sparks for every twentieth text liked there."""

from tests.api.conftest import World
from tests.api.test_communities import API, person


async def _publish(world: World, title: str) -> str:
    created = await world.client.post(f"{API}/me/works", json={"format": "post", "title": title})
    work = created.json()
    await world.client.patch(f"{API}/manage/works/{work['id']}", json={"body": "Рядок"})
    assert (await world.client.post(f"{API}/manage/works/{work['id']}/publish")).status_code == 200
    return str(work["slug"])


async def test_every_twentieth_like_in_the_tinder_earns_sparks_once(world: World) -> None:
    await person(world, world.client, "author@example.com", "Автор")
    slugs = [await _publish(world, f"Вірш {number}") for number in range(21)]
    async with world.other_client() as reader:
        await person(world, reader, "lesia@example.com", "Леся")

        async def balance() -> int:
            return int((await reader.get(f"{API}/me/wallet")).json()["balance"])

        before = await balance()
        # Liked on its own page first: the tinder has nothing new to count.
        assert (await reader.put(f"{API}/works/{slugs[20]}/like")).status_code == 204
        assert (await reader.put(f"{API}/works/{slugs[20]}/tinder-like")).json()["progress"] == 0

        for slug in slugs[:19]:
            assert (await reader.put(f"{API}/works/{slug}/tinder-like")).json()["rewarded"] is False
        assert (await reader.get(f"{API}/me/tinder")).json() == {
            "progress": 19,
            "goal": 20,
            "amount": 50,
            "rewarded": False,
        }
        # Taken back and given again: the same text counts once.
        assert (await reader.delete(f"{API}/works/{slugs[0]}/like")).status_code == 204
        assert (await reader.put(f"{API}/works/{slugs[0]}/tinder-like")).json()["progress"] == 19

        unpaid = await balance()
        last = (await reader.put(f"{API}/works/{slugs[19]}/tinder-like")).json()
        assert (last["progress"], last["rewarded"]) == (0, True)
        history = (await reader.get(f"{API}/me/wallet/transactions")).json()["items"]
        assert [row["amount"] for row in history if "тіндері" in row["note"]] == [50]
        assert await balance() >= unpaid + 50 > before
