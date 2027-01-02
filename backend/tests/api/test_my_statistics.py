"""An author sees what others did with their works, over a period; nobody sees anyone else's."""

from datetime import timedelta

from app.modules.analytics.tracking import today
from tests.api.conftest import World
from tests.api.test_communities import API, person


async def test_an_author_sees_their_own_numbers(world: World) -> None:
    await person(world, world.client, "author@example.com", "Автор")
    work = (await world.client.post(f"{API}/me/works", json={"format": "post", "title": "Вірш"})).json()
    await world.client.patch(f"{API}/manage/works/{work['id']}", json={"body": "Рядок"})
    assert (await world.client.post(f"{API}/manage/works/{work['id']}/publish")).status_code == 200
    async with world.other_client() as reader, world.other_client() as guest:
        await person(world, reader, "lesia@example.com", "Леся")
        url = f"{API}/works/{work['slug']}"
        assert (await reader.put(f"{url}/like")).status_code == 204
        assert (await reader.put(f"{url}/save")).status_code == 204
        # The author's own mark is not a reader's; a reader's says that they saw the work.
        assert (await world.client.put(f"{url}/like")).status_code in (204, 403, 409)

        answer = await world.client.get(f"{API}/me/statistics")
        assert answer.status_code == 200, answer.text
        mine = answer.json()
        assert mine["totals"] == {"views": 1, "likes": 1, "saves": 1, "comments": 0, "followers": 0}
        assert len(mine["series"]) == 30
        assert mine["series"][-1]["likes"] == 1
        assert [(row["slug"], row["likes"]) for row in mine["works"]] == [(work["slug"], 1)]

        # A period before anything happened is empty.
        end = today() - timedelta(days=10)
        earlier = (await world.client.get(f"{API}/me/statistics", params={"end": end.isoformat()})).json()
        assert earlier["totals"]["likes"] == 0

        theirs = (await reader.get(f"{API}/me/statistics")).json()
        assert theirs["totals"]["likes"] == 0 and theirs["works"] == []
        assert (await guest.get(f"{API}/me/statistics")).status_code == 401
