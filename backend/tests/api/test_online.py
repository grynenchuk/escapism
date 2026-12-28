"""How many are on the site, and who may stay out of the number."""

from sqlalchemy import text

from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_honours import writer


async def test_premium_members_may_stay_out_of_the_count(world: World) -> None:
    await person(world, world.client, "olena@example.com", "Олена")
    async with world.database.session() as session:
        await session.execute(text("update app.users set last_seen_at = now()"))
        await session.commit()
    assert (await world.client.get(f"{API}/online")).json() == {"count": 1}
    address = (await world.client.get(f"{API}/me")).json()["slug"]
    assert (await world.client.get(f"{API}/authors/{address}")).json()["online"] is True

    refused = await world.client.patch(f"{API}/me", json={"hide_online": True})
    assert refused.status_code == 403, refused.text

    async with world.database.session() as session:
        await session.execute(text("update app.profiles set premium_until = now() + interval '1 day'"))
        await session.commit()
    hidden = await world.client.patch(f"{API}/me", json={"hide_online": True})
    assert hidden.status_code == 200 and hidden.json()["hide_online"] is True, hidden.text
    assert (await world.client.get(f"{API}/online")).json() == {"count": 0}
    assert (await world.client.get(f"{API}/authors/{address}")).json()["online"] is False


async def test_the_people_list_marks_and_filters_those_online(world: World) -> None:
    one, two = world.client, world.other_client()
    await writer(world, one, "a@example.com", "Ада")
    await writer(world, two, "b@example.com", "Богдан")
    await two.get(f"{API}/me")
    for online in ("false", "true"):
        found = (await one.get(f"{API}/people?online={online}")).json()
        assert [(person["alias"], person["online"]) for person in found] == [("Богдан", True)]
